import React, { useMemo, useState } from 'react';
import {
  Ambulance,
  ClipboardList,
  Gavel,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Theater,
  Users,
} from 'lucide-react';
import { HapticButton } from './HapticButton';

type RuleCategoryFilter =
  | 'all'
  | 'legal'
  | 'area_service'
  | 'roleplay_asset'
  | 'sanctions_justice'
  | 'patient_companion'
  | 'kta_bpjs';

interface LegalBasisItem {
  code: string;
  title: string;
  summary: string;
}

interface RuleClause {
  code: string;
  title: string;
  detail: string;
}

interface RuleArticle {
  id: string;
  numberLabel: string;
  title: string;
  reference: string;
  category: Exclude<RuleCategoryFilter, 'all' | 'legal' | 'sanctions_justice'>;
  icon: 'shield' | 'clipboard' | 'siren' | 'theater' | 'ambulance' | 'users';
  clauses: RuleClause[];
}

interface SanctionTier {
  id: string;
  level: string;
  scope: string;
  accentClass: string;
  labelClass: string;
  examples: string;
  basis: string;
  penalty: string;
}

const LEGAL_BASIS_ITEMS: LegalBasisItem[] = [
  {
    code: 'Safe Zone Ordinance',
    title: 'UU Perlindungan Fasilitas Publik & Zona Aman',
    summary:
      'Melindungi rumah sakit, ambulans, dan area layanan publik dari gangguan ketertiban, kekerasan, serta tindak kriminal.',
  },
  {
    code: 'Public Service & Emergency Responder Act',
    title: 'UU Perlindungan Tenaga Kerja & Pelayanan Publik',
    summary:
      'Melindungi petugas medis yang sedang menjalankan tugas kemanusiaan dari penghinaan, ancaman, penghalangan tugas (Obstruction of Emergency Services), dan kekerasan fisik.',
  },
  {
    code: 'Penal Code — Fraud, Theft & Property Damage',
    title: 'UU Hukum Pidana & Perdata Kota',
    summary:
      'Mengatur penipuan/penggelapan tagihan (Bill Evading), pencurian/penyalahgunaan aset negara, serta perusakan fasilitas publik.',
  },
  {
    code: 'Medical Privacy Act',
    title: 'UU Perlindungan Data & Kerahasiaan Medis',
    summary:
      'Melindungi rekam medis pasien agar hanya dibuka sesuai prosedur hukum/persetujuan yang sah.',
  },
];

const RULE_ARTICLES: RuleArticle[] = [
  {
    id: 'pasal-1',
    numberLabel: 'Pasal 1',
    title: 'Ketertiban Area Rumah Sakit (Safe Zone)',
    reference: 'Rujukan: UU Perlindungan Fasilitas Publik & Zona Aman',
    category: 'area_service',
    icon: 'shield',
    clauses: [
      {
        code: '1.1',
        title: 'Dilarang Loitering',
        detail:
          'Warga tanpa kepentingan medis atau yang telah selesai berobat dilarang nongkrong, berkerumun, atau tidur di lobi maupun ruang IGD.',
      },
      {
        code: '1.2',
        title: 'Dilarang Membuat Kegaduhan (Trolling)',
        detail:
          'Dilarang berteriak, menyalakan boombox, berlarian tanpa tujuan, atau menaiki meja/fasilitas medis.',
      },
      {
        code: '1.3',
        title: 'Zona Bebas Senjata & Kriminal',
        detail:
          'Dilarang membawa/memperlihatkan senjata api maupun tajam (open carry), bertransaksi barang ilegal, berkelahi, menyandera, atau merampok di area RS.',
      },
      {
        code: '1.4',
        title: 'Etika Terhadap Tenaga Medis',
        detail:
          'Wajib bersikap sopan dan kooperatif. Penghinaan, pelecehan, pengancaman, atau serangan terhadap petugas dapat dilaporkan ke LSPD atas dugaan pelanggaran Public Service & Emergency Responder Act.',
      },
      {
        code: '1.5',
        title: 'Aturan Parkir',
        detail:
          'Kendaraan pribadi wajib parkir di slot resmi. Dilarang parkir di jalur ambulans atau drop-off IGD (pelanggaran dapat dikenakan penderekan/impound sesuai aturan lalu lintas/zona aman kota).',
      },
    ],
  },
  {
    id: 'pasal-2',
    numberLabel: 'Pasal 2',
    title: 'Prosedur Layanan & Administrasi',
    reference: 'Rujukan: UU Pelayanan Publik & Penal Code — Penipuan/Penggelapan',
    category: 'area_service',
    icon: 'clipboard',
    clauses: [
      {
        code: '2.1',
        title: 'Wajib Identitas',
        detail:
          'Warga wajib menunjukkan KTP / ID Card saat pendaftaran berobat, pembelian obat resep, maupun pembuatan dokumen medis.',
      },
      {
        code: '2.2',
        title: 'Antrean & Sistem Triase',
        detail:
          'Wajib mengantre tertib. Pasien kondisi kritis/mengancam nyawa (luka tembak, kecelakaan berat, henti jantung) diprioritaskan secara medis dibanding rawat jalan/administrasi.',
      },
      {
        code: '2.3',
        title: 'Pengurusan Dokumen (Surat Sehat / SKCK / Psikotes)',
        detail:
          'Pemohon wajib berpakaian rapi, sopan, serta mengikuti pemeriksaan fisik dan wawancara secara jujur. Pemalsuan keterangan dapat membatalkan dokumen dan diproses hukum.',
      },
      {
        code: '2.4',
        title: 'Kewajiban Pembayaran (Billing)',
        detail:
          'Seluruh tagihan medis wajib dilunasi sebelum meninggalkan RS. Kabur tanpa membayar (Bill Evading) berpotensi dilaporkan ke LSPD dan DOJ atas dugaan penggelapan/penipuan layanan.',
      },
    ],
  },
  {
    id: 'pasal-3',
    numberLabel: 'Pasal 3',
    title: 'Panggilan Darurat & TKP',
    reference: 'Rujukan: UU Pelayanan Darurat & Ketertiban Umum',
    category: 'area_service',
    icon: 'siren',
    clauses: [
      {
        code: '3.1',
        title: 'Layanan Darurat (911)',
        detail:
          'Gunakan hanya untuk kondisi darurat nyata dengan informasi kondisi serta lokasi yang akurat. Dilarang melakukan spam atau prank call (penyalahgunaan layanan darurat dapat dikenai denda/sanksi hukum kota).',
      },
      {
        code: '3.2',
        title: 'Aturan Red Zone',
        detail:
          'Dilarang memanggil medis masuk ke area konflik aktif (shootout, perampokan berlangsung, perang geng). Medis hanya boleh masuk setelah area dinyatakan aman (Code 4) oleh pihak kepolisian.',
      },
      {
        code: '3.3',
        title: 'Sterilisasi TKP',
        detail:
          'Warga sipil dilarang memindahkan atau menggotong korban luka berat/pingsan (incapacitated) tanpa alasan darurat/RP yang logis sebelum tim medis tiba, guna mencegah cedera lanjutan.',
      },
    ],
  },
  {
    id: 'pasal-4',
    numberLabel: 'Pasal 4',
    title: 'Aturan Roleplay Medis (IC & OOC)',
    reference: 'Rujukan: Aturan Roleplay Server & Integritas Pemeriksaan Medis',
    category: 'roleplay_asset',
    icon: 'theater',
    clauses: [
      {
        code: '4.1',
        title: 'Kejujuran Kondisi Luka (Anti-Powergaming)',
        detail:
          'Wajib menyampaikan riwayat dan tingkat keparahan luka secara jujur dan realistis melalui /do dan /me sesuai kejadian yang dialami.',
      },
      {
        code: '4.2',
        title: 'Etika Pasca-Perawatan',
        detail:
          'Warga yang baru disadarkan (revive) atau menjalani operasi berat dilarang langsung berlari kencang, melompat-lompat, atau mengemudi ugal-ugalan. Terapkan RP Fear dan RP Behavior.',
      },
      {
        code: '4.3',
        title: 'Larangan Revenge Kill (RK)',
        detail:
          'Dilarang langsung kembali ke lokasi baku tembak/konflik setelah mendapatkan penanganan medis.',
      },
      {
        code: '4.4',
        title: 'Kepatuhan Alat Bantu',
        detail:
          'Jika dokter menetapkan alat bantu (kursi roda, kruk, gips) dalam durasi tertentu, warga wajib memainkannya secara konsisten tanpa menyalahgunakan fitur/bug server.',
      },
    ],
  },
  {
    id: 'pasal-5',
    numberLabel: 'Pasal 5',
    title: 'Fasilitas & Kendaraan Dinas',
    reference: 'Rujukan: Penal Code — Pencurian, Perusakan & Penyalahgunaan Aset Negara',
    category: 'roleplay_asset',
    icon: 'ambulance',
    clauses: [
      {
        code: '5.1',
        title: 'Ruang Terbatas',
        detail:
          'Warga dilarang masuk ke ruang staf, ruang loker, farmasi, maupun ruang operasi tanpa izin petugas medis berwenang.',
      },
      {
        code: '5.2',
        title: 'Perlindungan Kendaraan Dinas',
        detail:
          'Dilarang menaiki, memindahkan, meminjam, mencuri, atau menabrak ambulans maupun kendaraan dinas LSMD yang sedang terparkir atau bertugas (dapat diproses oleh LSPD atas pencurian/perusakan aset negara).',
      },
    ],
  },
  {
    id: 'pasal-7',
    numberLabel: 'Pasal 7',
    title: 'Pendamping Pasien, Obat & Ketertiban Area Medis',
    reference: 'Tambahan Pasal Operasional — Privasi, Farmasi & Pemulihan Layanan',
    category: 'patient_companion',
    icon: 'users',
    clauses: [
      {
        code: '7.1',
        title: 'Batas Pendamping Pasien',
        detail:
          'Maksimal 1–2 orang pendamping yang diperbolehkan menemani pasien di ruang tunggu/konsultasi atas izin dokter agar tidak mengganggu kelancaran tindakan medis di IGD.',
      },
      {
        code: '7.2',
        title: 'Penggunaan Obat & Resep Medis',
        detail:
          'Obat resep dan paket Bandage/Pill resmi LSMD hanya untuk pemakaian pribadi sesuai identitas KTP; dilarang memperjualbelikan atau menimbun pasokan medis rumah sakit secara ilegal.',
      },
      {
        code: '7.3',
        title: 'Perekaman, Foto & Livestream (Camera RP)',
        detail:
          'Pengambilan foto, video, atau siaran langsung di area perawatan wajib menghormati privasi pasien dan petugas serta tidak mengganggu ruang tindakan klinis sesuai Medical Privacy Act.',
      },
      {
        code: '7.4',
        title: 'Mekanisme Pencabutan Blacklist Layanan',
        detail:
          'Warga yang masuk daftar pembatasan layanan administrasi akibat pelanggaran IC dapat mengajukan pemulihan status setelah melunasi kewajiban/tagihan, menyelesaikan proses hukum LSPD/DOJ, dan memperoleh persetujuan pimpinan LSMD.',
      },
    ],
  },
  {
    id: 'pasal-8',
    numberLabel: 'Pasal 8',
    title: 'Sistem KTA Instansi, Pengecualian All TNF & BPJS',
    reference: 'Regulasi Resmi Diskon & Identitas Instansi Futuristic Medical Department',
    category: 'kta_bpjs',
    icon: 'shield',
    clauses: [
      {
        code: '8.1',
        title: 'Daftar 8 Instansi Penerima Sistem KTA (Pangkat Di Atas Import)',
        detail:
          'Sistem KTA hanya berlaku bagi anggota LSPD, LVPD, SFPD, Pemerintah, Bengkel, Pedagang, BIN, dan CNN yang berpangkat di atas Import, sedang bertugas (On-Duty mengenakan seragam dinas resmi), serta menunjukkan KTP atau KTA yang sah.',
      },
      {
        code: '8.2',
        title: 'KTA Tidak Berlaku Bagi All TNF (Wajib Arahkan ke BPJS)',
        detail:
          'Sistem KTA TIDAK BERLAKU bagi seluruh personel All TNF. Jika anggota All TNF (maupun personel di pangkat Import ke bawah) ingin mendapatkan diskon biaya medis, petugas wajib mengarahkan mereka untuk membuat BPJS terlebih dahulu.',
      },
      {
        code: '8.3',
        title: 'Rincian Diskon BPJS Aktif (25% Operasi & Treatment)',
        detail:
          'Pendaftaran BPJS Baru sebesar Rp 2.500.000 (Perpanjangan Rp 400.000) memberikan potongan harga 25% untuk Operasi Berat (menjadi Rp 525.000), Operasi Lokal (menjadi Rp 375.000), dan Treatment (menjadi Rp 93.750).',
      },
    ],
  },
];

const SANCTION_TIERS: SanctionTier[] = [
  {
    id: 'ringan',
    level: 'Pelanggaran Ringan',
    scope: 'Ranah In-Character (IC)',
    accentClass: 'border-t-2 border-amber-500',
    labelClass: 'text-amber-800',
    examples:
      'Loitering di lobi/IGD, parkir sembarangan di jalur ambulans atau drop-off IGD, serta membuat kegaduhan ringan tanpa niat jahat.',
    basis: 'Ketertiban Area Rumah Sakit & Safe Zone Ordinance.',
    penalty:
      'Teguran lisan humanis hingga 2 kali oleh petugas medis/keamanan RS, penertiban area, atau pengawalan keluar lobi.',
  },
  {
    id: 'sedang',
    level: 'Pelanggaran Sedang',
    scope: 'Ranah In-Character (IC)',
    accentClass: 'border-t-2 border-orange-500',
    labelClass: 'text-orange-800',
    examples:
      'Memaksa masuk ruang terbatas, menghalangi petugas yang menangani pasien, kabur tanpa membayar tagihan (Bill Evading), atau spam/prank panggilan darurat 911.',
    basis: 'Public Service & Emergency Responder Act serta Penal Code (Fraud).',
    penalty:
      'Penolakan layanan non-darurat sementara, pelaporan resmi ke LSPD/DOJ untuk denda atau penahanan IC, serta pencabutan layanan administrasi (Surat Sehat/SKCK).',
  },
  {
    id: 'berat',
    level: 'Pelanggaran Berat',
    scope: 'Ranah In-Character (IC)',
    accentClass: 'border-t-2 border-rose-600',
    labelClass: 'text-rose-800',
    examples:
      'Ancaman kekerasan, penganiayaan tenaga medis, membawa/menodongkan senjata di area RS, penyanderaan, pencurian atau perusakan kendaraan dinas LSMD.',
    basis: 'Safe Zone Ordinance, Penal Code (Assault, Theft & Property Damage).',
    penalty:
      'Pemanggilan langsung LSPD (prioritas/darurat), pelaporan pidana penuh ke DOJ, serta masuk daftar Blacklist Layanan Administrasi LSMD sesuai putusan pimpinan & pengadilan.',
  },
  {
    id: 'ooc',
    level: 'Pelanggaran Server Rules',
    scope: 'Ranah Out-Of-Character (OOC)',
    accentClass: 'border-t-2 border-[#0B1F3A]',
    labelClass: 'text-[#0B1F3A]',
    examples:
      'Powergaming kondisi luka via /do, Force RP saat pemeriksaan medis, Revenge Kill (RK), Metagaming, trolling berat, atau penyalahgunaan bug alat bantu medis.',
    basis: 'Aturan Roleplay Server & Integritas Simulasi Medis.',
    penalty:
      'Dokumentasi bukti (rekaman/screenshot/chatlog) dan pelaporan langsung ke Tim Staff / Admin Server untuk penindakan sanksi OOC sesuai rules server.',
  },
];

const DUE_PROCESS_POINTS = [
  'Seluruh penindakan pelanggaran IC wajib didasarkan pada bukti sah (rekaman CCTV area rumah sakit, keterangan saksi petugas, bodycam, atau catatan tagihan resmi).',
  'Warga memiliki hak penuh mengajukan keberatan atau banding melalui jalur hukum resmi kepada Departemen Kehakiman (DOJ) dan Pengadilan Kota Los Santos apabila merasa dirugikan oleh keputusan blacklist atau sanksi administrasi.',
  'Petugas LSMD dan keamanan dilarang melakukan tindakan main hakim sendiri; setiap tindak pidana diserahkan sepenuhnya kepada LSPD dan DOJ sesuai proses hukum yang berlaku.',
];

interface CitizenRulesViewProps {
  onOpenFees?: () => void;
  onOpenContacts?: () => void;
}

export const CitizenRulesView: React.FC<CitizenRulesViewProps> = ({
  onOpenFees,
  onOpenContacts,
}) => {
  const [filter, setFilter] = useState<RuleCategoryFilter>('all');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const filteredLegalBasis = useMemo(() => {
    if (filter !== 'all' && filter !== 'legal') return [];
    if (!q) return LEGAL_BASIS_ITEMS;
    return LEGAL_BASIS_ITEMS.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
    );
  }, [filter, q]);

  const filteredArticles = useMemo(() => {
    return RULE_ARTICLES.filter((art) => {
      if (filter !== 'all' && art.category !== filter) return false;
      if (!q) return true;
      const inArticle =
        art.numberLabel.toLowerCase().includes(q) ||
        art.title.toLowerCase().includes(q) ||
        art.reference.toLowerCase().includes(q);
      const inClauses = art.clauses.some(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.detail.toLowerCase().includes(q)
      );
      return inArticle || inClauses;
    }).map((art) => {
      if (!q) return art;
      const matchingClauses = art.clauses.filter(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.detail.toLowerCase().includes(q)
      );
      return {
        ...art,
        clauses: matchingClauses.length > 0 ? matchingClauses : art.clauses,
      };
    });
  }, [filter, q]);

  const filteredSanctions = useMemo(() => {
    if (filter !== 'all' && filter !== 'sanctions_justice') return [];
    if (!q) return SANCTION_TIERS;
    return SANCTION_TIERS.filter(
      (tier) =>
        tier.level.toLowerCase().includes(q) ||
        tier.scope.toLowerCase().includes(q) ||
        tier.examples.toLowerCase().includes(q) ||
        tier.basis.toLowerCase().includes(q) ||
        tier.penalty.toLowerCase().includes(q)
    );
  }, [filter, q]);

  const showDueProcess = useMemo(() => {
    if (filter !== 'all' && filter !== 'sanctions_justice') return false;
    if (!q) return true;
    return (
      'due process keadilan pengadilan banding doj cctv'.includes(q) ||
      DUE_PROCESS_POINTS.some((p) => p.toLowerCase().includes(q))
    );
  }, [filter, q]);

  const renderArticleIcon = (icon: RuleArticle['icon']) => {
    switch (icon) {
      case 'shield':
        return <ShieldAlert className="w-4 h-4 text-cyan-700 shrink-0" />;
      case 'clipboard':
        return <ClipboardList className="w-4 h-4 text-cyan-700 shrink-0" />;
      case 'siren':
        return <Siren className="w-4 h-4 text-rose-700 shrink-0" />;
      case 'theater':
        return <Theater className="w-4 h-4 text-amber-700 shrink-0" />;
      case 'ambulance':
        return <Ambulance className="w-4 h-4 text-emerald-700 shrink-0" />;
      case 'users':
        return <Users className="w-4 h-4 text-cyan-700 shrink-0" />;
    }
  };

  const filterButtons: Array<{ id: RuleCategoryFilter; label: string }> = [
    { id: 'all', label: 'Semua Regulasi' },
    { id: 'legal', label: 'Dasar Hukum' },
    { id: 'area_service', label: 'Pasal 1–3 · Area & Darurat' },
    { id: 'roleplay_asset', label: 'Pasal 4–5 · Roleplay & Aset' },
    { id: 'sanctions_justice', label: 'Pasal 6 & Due Process' },
    { id: 'patient_companion', label: 'Pasal 7 · Tamu & Obat' },
    { id: 'kta_bpjs', label: 'Pasal 8 · KTA & BPJS' },
  ];

  const totalMatches =
    filteredLegalBasis.length +
    filteredArticles.length +
    filteredSanctions.length +
    (showDueProcess ? 1 : 0);

  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-8">
      {/* Editorial Institutional Header */}
      <div className="border-b border-slate-200 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-3xl">
          <div className="text-xs font-mono uppercase tracking-wider text-amber-700 font-semibold">
            Los Santos Medical Department · Safe Zone &amp; Roleplay Governance
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mt-1.5 [text-wrap:balance]">
            Regulasi &amp; Tata Tertib Warga (LSMD)
          </h2>
          <div className="mt-3 h-0.5 w-16 bg-amber-500" />
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">
            Seluruh warga Kota Los Santos wajib mematuhi peraturan di bawah ini demi menjaga
            ketertiban, keselamatan, dan kualitas <em>roleplay</em> medis di seluruh fasilitas{' '}
            <strong className="text-slate-900">Los Santos Medical Department (LSMD)</strong>{' '}
            (All Saints General Hospital &amp; County General Hospital).
          </p>
        </div>

        {(onOpenFees || onOpenContacts) && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onOpenFees && (
              <HapticButton
                haptic="tap"
                onClick={onOpenFees}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap"
              >
                Tarif &amp; Syarat KTP
              </HapticButton>
            )}
            {onOpenContacts && (
              <HapticButton
                haptic="tap"
                onClick={onOpenContacts}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#13325c] text-xs font-semibold text-white whitespace-nowrap"
              >
                Kontak Darurat 911
              </HapticButton>
            )}
          </div>
        )}
      </div>

      {/* Interactive Filter Tabs & Keyword Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 min-w-max">
            {filterButtons.map((btn) => {
              const active = filter === btn.id;
              return (
                <HapticButton
                  key={btn.id}
                  haptic="tap"
                  onClick={() => setFilter(btn.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-white text-slate-900 font-semibold shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                >
                  {btn.label}
                </HapticButton>
              );
            })}
          </div>
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari pasal, loitering, bill evading, 911..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
          />
        </div>
      </div>

      {totalMatches === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-slate-600">
            Tidak ditemukan pasal atau aturan yang cocok dengan kata kunci &ldquo;{query}&rdquo;.
          </p>
          <HapticButton
            haptic="tap"
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
            className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
          >
            Tampilkan Semua Pasal
          </HapticButton>
        </div>
      )}

      {/* Dasar Hukum & Rujukan Perundang-Undangan */}
      {filteredLegalBasis.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2 text-[#0B1F3A]">
              <Scale className="w-4 h-4 text-amber-600 shrink-0" />
              <h3 className="text-lg font-semibold">Dasar Hukum &amp; Rujukan Perundang-Undangan</h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
              Regulasi operasional LSMD ini disusun selaras dengan{' '}
              <strong className="text-slate-800">Undang-Undang Kota / Penal Code Los Santos</strong>{' '}
              dan <strong className="text-slate-800">Peraturan Pemerintah Kota (City Ordinance)</strong>:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredLegalBasis.map((law) => (
              <div
                key={law.code}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-1.5"
              >
                <div className="text-xs font-mono font-semibold text-cyan-800">{law.code}</div>
                <h4 className="text-sm font-semibold text-slate-900">{law.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{law.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pasal 1–5 and Pasal 7 */}
      {filteredArticles.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredArticles.map((article) => (
            <article
              key={article.id}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 flex flex-col"
            >
              <div className="border-b border-slate-100 pb-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="font-semibold text-amber-700">{article.numberLabel}</span>
                  {renderArticleIcon(article.icon)}
                </div>
                <h3 className="text-lg font-semibold text-[#0B1F3A]">{article.title}</h3>
                <p className="text-xs text-slate-500 italic">{article.reference}</p>
              </div>

              <div className="divide-y divide-slate-100">
                {article.clauses.map((clause) => (
                  <div key={clause.code} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-cyan-700 shrink-0">
                        {clause.code}
                      </span>
                      <h4 className="text-sm font-semibold text-slate-900">{clause.title}</h4>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed pl-7">
                      {clause.detail}
                    </p>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pasal 6: Klasifikasi Sanksi & Mekanisme Hukum (Anti-Bumerang) */}
      {filteredSanctions.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-xs font-mono font-semibold text-rose-700">
                Pasal 6 · Klasifikasi Penegakan &amp; Akuntabilitas
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-[#0B1F3A] mt-0.5">
                Klasifikasi Sanksi &amp; Mekanisme Hukum (Anti-Bumerang)
              </h3>
            </div>
            <span className="text-xs font-mono text-slate-500">
              4 Tingkatan Pelanggaran IC &amp; OOC
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredSanctions.map((tier) => (
              <div
                key={tier.id}
                className={`rounded-lg border border-slate-200 bg-slate-50/50 p-5 space-y-3 ${tier.accentClass}`}
              >
                <div className="flex items-baseline justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                  <h4 className={`text-base font-semibold ${tier.labelClass}`}>{tier.level}</h4>
                  <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
                    {tier.scope}
                  </span>
                </div>

                <dl className="space-y-2 text-xs leading-relaxed">
                  <div>
                    <dt className="font-semibold text-slate-800">Contoh Pelanggaran</dt>
                    <dd className="text-slate-600 mt-0.5">{tier.examples}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-800">Dasar Rujukan</dt>
                    <dd className="text-slate-600 mt-0.5">{tier.basis}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-800">Sanksi &amp; Penindakan</dt>
                    <dd className="text-slate-700 mt-0.5">{tier.penalty}</dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Klausul Keadilan & Pengadilan (Due Process) */}
      {showDueProcess && (
        <div className="rounded-xl border border-slate-200 bg-[#0B1F3A] text-white p-6 sm:p-7 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-white/15 pb-4">
            <div className="space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-amber-300 font-semibold">
                Jaminan Perlindungan Hukum Warga
              </div>
              <h3 className="text-lg sm:text-xl font-semibold flex items-center gap-2">
                <Gavel className="w-5 h-5 text-amber-300 shrink-0" />
                <span>Klausul Keadilan &amp; Pengadilan (Due Process)</span>
              </h3>
            </div>
            <ShieldCheck className="w-6 h-6 text-cyan-300 shrink-0 hidden sm:block" />
          </div>

          <ol className="space-y-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
            {DUE_PROCESS_POINTS.map((point, index) => (
              <li key={point} className="flex items-start gap-3">
                <span className="font-mono font-semibold text-amber-300 tabular-nums shrink-0 mt-0.5">
                  0{index + 1}.
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};
