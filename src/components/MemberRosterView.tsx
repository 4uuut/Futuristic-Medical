import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, LayoutGrid, List, Search, Shield, X } from 'lucide-react';
import type { DepartmentMember, MemberRankTier } from '../types/medical';
import type { TranslationBundle } from '../i18n/translations';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';
import {
  resolveMemberSalaryBreakdown,
  SALARY_PAYOUT_CYCLE_WEEKS,
  SALARY_TAX_THRESHOLD,
} from '../utils/samdCsvParser';

interface MemberRosterViewProps {
  members: DepartmentMember[];
  t: TranslationBundle;
}

function getMemberDutyCount(m: DepartmentMember): number {
  const fromDaily = m.dailyAttendance
    ? Object.values(m.dailyAttendance).filter((v) => v === '✅').length
    : 0;
  return Math.max(m.dutyCount ?? 0, fromDaily);
}

function getMemberIzinCount(m: DepartmentMember): number {
  const fromDaily = m.dailyAttendance
    ? Object.values(m.dailyAttendance).filter((v) => v === '📝').length
    : 0;
  return Math.max(m.cutiCount ?? 0, fromDaily);
}

function getMemberAlpaCount(m: DepartmentMember): number {
  const fromDaily = m.dailyAttendance
    ? Object.values(m.dailyAttendance).filter((v) => v === '❌').length
    : 0;
  return Math.max(m.absenCount ?? 0, fromDaily);
}

function formatRupiah(value: number): string {
  const rounded = Math.round(value || 0);
  if (rounded < 0) return `-Rp${Math.abs(rounded).toLocaleString('id-ID')}`;
  return `Rp${rounded.toLocaleString('id-ID')}`;
}

export const MemberRosterView: React.FC<MemberRosterViewProps> = ({
  members,
  t,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | MemberRankTier>('all');
  const [rankFilter, setRankFilter] = useState<string>('ALL');
  const [salaryFilter, setSalaryFilter] = useState<
    'all' | 'eligible' | 'req_gaji' | 'belum_req' | 'taxable' | 'tax_free'
  >('all');
  const [attendanceFilter, setAttendanceFilter] = useState<
    'all' | 'min_3_duty' | 'has_duty' | 'has_izin' | 'has_alpa'
  >('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');
  const [query, setQuery] = useState('');

  const uniqueRanks = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) {
      if (m.rank) set.add(m.rank);
    }
    return Array.from(set);
  }, [members]);

  const counts = useMemo(() => {
    return {
      total: members.length,
      command: members.filter((m) => m.rankTier === 'command').length,
      specialist: members.filter((m) => m.rankTier === 'specialist').length,
      paramedic: members.filter((m) => m.rankTier === 'paramedic').length,
    };
  }, [members]);

  const overallAttendanceSummary = useMemo(() => {
    let totalDuty = 0;
    let totalIzin = 0;
    let totalAlpa = 0;
    let membersWithDuty = 0;
    let membersMin3Duty = 0;
    let membersWithIzin = 0;
    let membersWithAlpa = 0;
    for (const m of members) {
      const duty = getMemberDutyCount(m);
      const izin = getMemberIzinCount(m);
      const alpa = getMemberAlpaCount(m);
      totalDuty += duty;
      totalIzin += izin;
      totalAlpa += alpa;
      if (duty > 0) membersWithDuty += 1;
      if (duty >= 3) membersMin3Duty += 1;
      if (izin > 0) membersWithIzin += 1;
      if (alpa > 0) membersWithAlpa += 1;
    }
    return {
      totalDuty,
      totalIzin,
      totalAlpa,
      membersWithDuty,
      membersMin3Duty,
      membersWithIzin,
      membersWithAlpa,
    };
  }, [members]);

  const overallSalarySummary = useMemo(() => {
    const reqGajiMembers = members.filter((m) => m.reqGaji);
    const eligibleMembers = reqGajiMembers.filter((m) => getMemberDutyCount(m) >= 3);

    const totalReqGajiGross = reqGajiMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalReqGajiTax = reqGajiMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const totalReqGajiNet = reqGajiMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );

    const totalEligibleGross = eligibleMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalEligibleTax = eligibleMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const totalEligibleNet = eligibleMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );

    const eligibleGajiAwal = eligibleMembers.reduce((sum, m) => sum + (m.gajiAwalNum ?? 0), 0);
    const eligibleBonus = eligibleMembers.reduce((sum, m) => sum + (m.bonusNum ?? 0), 0);
    const eligiblePotongan = eligibleMembers.reduce((sum, m) => sum + (m.potonganNum ?? 0), 0);

    const totalAllGross = members.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalAllTax = members.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const totalAllNet = members.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );
    const taxableCount = members.filter((m) => resolveMemberSalaryBreakdown(m).isTaxable).length;
    const taxFreeCount = Math.max(0, members.length - taxableCount);

    return {
      reqGajiCount: reqGajiMembers.length,
      belumReqCount: Math.max(0, members.length - reqGajiMembers.length),
      eligibleCount: eligibleMembers.length,
      reqGajiBelowDutyCount: Math.max(0, reqGajiMembers.length - eligibleMembers.length),
      totalReqGaji: totalReqGajiGross,
      totalReqGajiTax,
      totalReqGajiNet,
      totalEligibleGaji: totalEligibleGross,
      totalEligibleTax,
      totalEligibleNet,
      eligibleGajiAwal,
      eligibleBonus,
      eligiblePotongan,
      totalAllRoster: totalAllGross,
      totalAllTax,
      totalAllNet,
      taxableCount,
      taxFreeCount,
    };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const numericQ = q.replace(/[^\d]/g, '');
    return members.filter((m) => {
      const duty = getMemberDutyCount(m);
      const izin = getMemberIzinCount(m);
      const alpa = getMemberAlpaCount(m);
      const isEligible = Boolean(m.reqGaji) && duty >= 3;
      const breakdown = resolveMemberSalaryBreakdown(m);

      if (tierFilter !== 'all' && m.rankTier !== tierFilter) return false;
      if (rankFilter !== 'ALL' && m.rank !== rankFilter) return false;
      if (salaryFilter === 'eligible' && !isEligible) return false;
      if (salaryFilter === 'req_gaji' && !m.reqGaji) return false;
      if (salaryFilter === 'belum_req' && m.reqGaji) return false;
      if (salaryFilter === 'taxable' && !breakdown.isTaxable) return false;
      if (salaryFilter === 'tax_free' && breakdown.isTaxable) return false;
      if (attendanceFilter === 'min_3_duty' && duty < 3) return false;
      if (attendanceFilter === 'has_duty' && duty <= 0) return false;
      if (attendanceFilter === 'has_izin' && izin <= 0) return false;
      if (attendanceFilter === 'has_alpa' && alpa <= 0) return false;
      if (!q) return true;
      const salaryNum = breakdown.grossSalary;
      const salaryText = `${m.totalSalary || formatRupiah(salaryNum)} ${formatRupiah(breakdown.netSalary)} ${breakdown.isTaxable ? 'kena pajak 15%' : 'bebas pajak'}`.toLowerCase();
      const reqLabel = isEligible
        ? 'sudah req gaji layak minimal duty 3'
        : m.reqGaji
          ? 'sudah req gaji'
          : 'belum req gaji';
      const attendanceText = `duty ${duty} izin ${izin} cuti ${izin} alpa ${alpa} absen ${alpa}`;
      return (
        m.name.toLowerCase().includes(q) ||
        m.rank.toLowerCase().includes(q) ||
        m.badgeId.toLowerCase().includes(q) ||
        m.division.toLowerCase().includes(q) ||
        m.specialty.toLowerCase().includes(q) ||
        salaryText.includes(q) ||
        reqLabel.includes(q) ||
        attendanceText.includes(q) ||
        (numericQ.length >= 4 &&
          (String(salaryNum).includes(numericQ) || String(breakdown.netSalary).includes(numericQ)))
      );
    });
  }, [attendanceFilter, members, query, rankFilter, salaryFilter, tierFilter]);

  const filteredAttendanceSummary = useMemo(() => {
    let duty = 0;
    let izin = 0;
    let alpa = 0;
    for (const m of filteredMembers) {
      duty += getMemberDutyCount(m);
      izin += getMemberIzinCount(m);
      alpa += getMemberAlpaCount(m);
    }
    return { duty, izin, alpa };
  }, [filteredMembers]);

  const filteredSalarySummary = useMemo(() => {
    const totalSalary = filteredMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalTax = filteredMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const totalNetSalary = filteredMembers.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );
    const reqGajiFiltered = filteredMembers.filter((m) => m.reqGaji);
    const eligibleFiltered = reqGajiFiltered.filter((m) => getMemberDutyCount(m) >= 3);
    const totalReqGajiFiltered = reqGajiFiltered.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalReqGajiNetFiltered = reqGajiFiltered.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );
    const totalEligibleFiltered = eligibleFiltered.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).grossSalary,
      0
    );
    const totalEligibleTaxFiltered = eligibleFiltered.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).taxAmount,
      0
    );
    const totalEligibleNetFiltered = eligibleFiltered.reduce(
      (sum, m) => sum + resolveMemberSalaryBreakdown(m).netSalary,
      0
    );
    const gajiAwal = filteredMembers.reduce((sum, m) => sum + (m.gajiAwalNum ?? 0), 0);
    const bonus = filteredMembers.reduce((sum, m) => sum + (m.bonusNum ?? 0), 0);
    const potongan = filteredMembers.reduce((sum, m) => sum + (m.potonganNum ?? 0), 0);
    return {
      totalSalary,
      totalTax,
      totalNetSalary,
      reqGajiCount: reqGajiFiltered.length,
      eligibleCount: eligibleFiltered.length,
      totalReqGajiFiltered,
      totalReqGajiNetFiltered,
      totalEligibleFiltered,
      totalEligibleTaxFiltered,
      totalEligibleNetFiltered,
      gajiAwal,
      bonus,
      potongan,
    };
  }, [filteredMembers]);

  const hasActiveFilter =
    tierFilter !== 'all' ||
    rankFilter !== 'ALL' ||
    salaryFilter !== 'all' ||
    attendanceFilter !== 'all' ||
    query.trim() !== '';

  const tierTabs: Array<{ id: 'all' | MemberRankTier; label: string }> = [
    { id: 'all', label: `${t.members.filterAll} (${counts.total})` },
    { id: 'command', label: `${t.members.filterCommand} (${counts.command})` },
    { id: 'specialist', label: `${t.members.filterSpecialist} (${counts.specialist})` },
    { id: 'paramedic', label: `${t.members.filterParamedic} (${counts.paramedic})` },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-6">
      <div className="border-b border-slate-200 pb-6">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
          {t.members.title}
        </h2>
        <div className="mt-3 h-0.5 w-16 bg-amber-500" />
        <p className="text-sm text-slate-600 mt-3 max-w-2xl">{t.members.subtitle}</p>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Anggota Aktif</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {counts.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">{t.members.filterCommand}</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-[#0B1F3A] mt-1">
            {counts.command}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">{t.members.filterSpecialist}</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-cyan-700 mt-1">
            {counts.specialist}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">{t.members.filterParamedic}</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-emerald-700 mt-1">
            {counts.paramedic}
          </div>
        </div>
      </div>

      {/* Rekapitulasi Duty, Izin & Alpa Anggota */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-600">Total Duty Anggota</div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
              {overallAttendanceSummary.membersWithDuty} personel tercatat duty
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-mono font-bold tabular-nums text-emerald-700">
              {filteredAttendanceSummary.duty}
            </div>
            {hasActiveFilter && (
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                dari {overallAttendanceSummary.totalDuty} total
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-600">Total Izin Anggota</div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
              {overallAttendanceSummary.membersWithIzin} personel pernah izin
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-mono font-bold tabular-nums text-sky-700">
              {filteredAttendanceSummary.izin}
            </div>
            {hasActiveFilter && (
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                dari {overallAttendanceSummary.totalIzin} total
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-600">Total Alpa Anggota</div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
              {overallAttendanceSummary.membersWithAlpa} personel tercatat alpa
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-mono font-bold tabular-nums text-rose-700">
              {filteredAttendanceSummary.alpa}
            </div>
            {hasActiveFilter && (
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                dari {overallAttendanceSummary.totalAlpa} total
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pencarian & Rekapitulasi Total Gaji Anggota */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Pencarian &amp; Rekapitulasi Gaji Anggota
            </h3>
            <span className="text-[11px] font-mono font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
              Cair Setiap {SALARY_PAYOUT_CYCLE_WEEKS} Minggu Sekali · Pajak 15% (Gaji ≥{' '}
              {formatRupiah(SALARY_TAX_THRESHOLD)})
            </span>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setTierFilter('all');
                setRankFilter('ALL');
                setSalaryFilter('all');
                setAttendanceFilter('all');
                setQuery('');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-700 hover:text-cyan-900 cursor-pointer w-fit"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset Pencarian &amp; Filter</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-700">
                  Gaji Bersih Cair / {SALARY_PAYOUT_CYCLE_WEEKS} Minggu (≥3 Duty)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setSalaryFilter((prev) => (prev === 'eligible' ? 'all' : 'eligible'));
                  }}
                  className="text-[11px] font-medium text-emerald-700 hover:text-emerald-900 underline cursor-pointer shrink-0"
                >
                  {salaryFilter === 'eligible' ? 'Tampilkan Semua' : 'Filter'}
                </button>
              </div>
              <div className="text-xl font-mono font-bold tabular-nums text-emerald-700 mt-1">
                {formatRupiah(overallSalarySummary.totalEligibleNet)}
              </div>
            </div>
            <div className="text-[11px] font-mono text-slate-600 mt-2 space-y-0.5 tabular-nums">
              <div>
                {overallSalarySummary.eligibleCount} dari {counts.total} anggota layak (Bruto{' '}
                {formatRupiah(overallSalarySummary.totalEligibleGaji)})
              </div>
              <div className="text-amber-700">
                Pajak 15% (≥4 Jt): -{formatRupiah(overallSalarySummary.totalEligibleTax)}
              </div>
              <div className="text-slate-500">
                Req Gaji: {overallSalarySummary.reqGajiCount} (Bersih{' '}
                {formatRupiah(overallSalarySummary.totalReqGajiNet)})
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="text-xs text-slate-600">Total Gaji Bersih Seluruh Anggota</div>
            <div className="text-xl font-mono font-bold tabular-nums text-[#0B1F3A] mt-1">
              {formatRupiah(overallSalarySummary.totalAllNet)}
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-1 space-y-0.5 tabular-nums">
              <div>Bruto {formatRupiah(overallSalarySummary.totalAllRoster)}</div>
              <div className="text-amber-700">
                Pajak 15% ({overallSalarySummary.taxableCount} kena pajak): -
                {formatRupiah(overallSalarySummary.totalAllTax)}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-cyan-200/80 bg-cyan-50/40 p-3.5">
            <div className="text-xs text-slate-600">
              Gaji Bersih ({hasActiveFilter ? 'Hasil Filter' : 'Semua Tampil'})
            </div>
            <div className="text-xl font-mono font-bold tabular-nums text-cyan-800 mt-1">
              {formatRupiah(filteredSalarySummary.totalNetSalary)}
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-1 space-y-0.5 tabular-nums">
              <div>
                {filteredMembers.length} anggota · Bruto{' '}
                {formatRupiah(filteredSalarySummary.totalSalary)}
              </div>
              <div className="text-amber-700">
                Pajak 15%: -{formatRupiah(filteredSalarySummary.totalTax)}
              </div>
              <div className="text-cyan-800">
                Layak ≥3 Duty: {filteredSalarySummary.eligibleCount} (
                {formatRupiah(filteredSalarySummary.totalEligibleNetFiltered)})
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-600">Komponen Gaji (Filter Aktif)</div>
            <div className="mt-1.5 space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between text-slate-700">
                <span>Gaji Awal</span>
                <span className="font-semibold">{formatRupiah(filteredSalarySummary.gajiAwal)}</span>
              </div>
              <div className="flex items-center justify-between text-emerald-700">
                <span>Bonus</span>
                <span className="font-semibold">+{formatRupiah(filteredSalarySummary.bonus)}</span>
              </div>
              <div className="flex items-center justify-between text-rose-600">
                <span>Potongan</span>
                <span className="font-semibold">-{formatRupiah(filteredSalarySummary.potongan)}</span>
              </div>
              <div className="flex items-center justify-between text-amber-700 border-t border-slate-100 pt-1">
                <span>Pajak 15% (≥4 Jt)</span>
                <span className="font-semibold">-{formatRupiah(filteredSalarySummary.totalTax)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Segmented Bar, Rank Filter, Req Gaji Filter, Kehadiran Filter, View Toggle & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {tierTabs.map((tab) => {
            const active = tierFilter === tab.id;
            return (
              <HapticButton
                key={tab.id}
                haptic="tap"
                onClick={() => setTierFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </HapticButton>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter Pangkat"
            value={rankFilter}
            onChange={(e) => {
              triggerHaptic('tap');
              setRankFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-cyan-600 focus:outline-none"
          >
            <option value="ALL">Semua Pangkat ({uniqueRanks.length})</option>
            {uniqueRanks.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Status Req Gaji & Pajak"
            value={salaryFilter}
            onChange={(e) => {
              triggerHaptic('tap');
              setSalaryFilter(
                e.target.value as
                  | 'all'
                  | 'eligible'
                  | 'req_gaji'
                  | 'belum_req'
                  | 'taxable'
                  | 'tax_free'
              );
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-cyan-600 focus:outline-none"
          >
            <option value="all">Semua Gaji ({counts.total})</option>
            <option value="eligible">
              Req Gaji &amp; Min. 3 Duty ({overallSalarySummary.eligibleCount})
            </option>
            <option value="req_gaji">Sudah Req Gaji ({overallSalarySummary.reqGajiCount})</option>
            <option value="belum_req">Belum Req Gaji ({overallSalarySummary.belumReqCount})</option>
            <option value="taxable">Kena Pajak 15% ≥4 Jt ({overallSalarySummary.taxableCount})</option>
            <option value="tax_free">Bebas Pajak &lt;4 Jt ({overallSalarySummary.taxFreeCount})</option>
          </select>

          <select
            aria-label="Filter Duty Izin Alpa"
            value={attendanceFilter}
            onChange={(e) => {
              triggerHaptic('tap');
              setAttendanceFilter(
                e.target.value as 'all' | 'min_3_duty' | 'has_duty' | 'has_izin' | 'has_alpa'
              );
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-cyan-600 focus:outline-none"
          >
            <option value="all">Semua Kehadiran</option>
            <option value="min_3_duty">
              Min. Duty 3 Hari ({overallAttendanceSummary.membersMin3Duty})
            </option>
            <option value="has_duty">Ada Duty ({overallAttendanceSummary.membersWithDuty})</option>
            <option value="has_izin">Ada Izin ({overallAttendanceSummary.membersWithIzin})</option>
            <option value="has_alpa">Ada Alpa ({overallAttendanceSummary.membersWithAlpa})</option>
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, ID, pangkat, atau gaji..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <HapticButton
              haptic="tap"
              aria-label="Tampilan Tabel"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <List className="w-4 h-4" />
            </HapticButton>
            <HapticButton
              haptic="tap"
              aria-label="Tampilan Kartu"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded ${
                viewMode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </HapticButton>
          </div>
        </div>
      </div>

      {/* Table or Card Grid */}
      {filteredMembers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Tidak ada anggota yang cocok dengan pencarian atau filter saat ini.
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-start border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-3.5 text-start">ID</th>
                <th className="py-3 px-3.5 text-start">{t.members.colName}</th>
                <th className="py-3 px-3.5 text-start">{t.members.colRank}</th>
                <th className="py-3 px-3.5 text-start">{t.members.colDivision}</th>
                <th className="py-3 px-3.5 text-start">{t.members.colSpecialty}</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Duty</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Izin</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Alpa</th>
                <th className="py-3 px-3.5 text-start whitespace-nowrap">Req Gaji</th>
                <th className="py-3 px-3.5 text-end whitespace-nowrap">Gaji Bersih (3 Mgg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMembers.map((member) => {
                const breakdown = resolveMemberSalaryBreakdown(member);
                const hasAdjustment = Boolean(member.bonusNum) || Boolean(member.potonganNum);
                const dutyVal = getMemberDutyCount(member);
                const izinVal = getMemberIzinCount(member);
                const alpaVal = getMemberAlpaCount(member);
                return (
                  <tr
                    key={member.id}
                    onClick={() => triggerHaptic('tap')}
                    className="hover:bg-slate-50/80 cursor-pointer"
                  >
                    <td className="py-3 px-3.5 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {member.badgeId}
                    </td>
                    <td className="py-3 px-3.5 font-semibold text-[#0B1F3A]">{member.name}</td>
                    <td className="py-3 px-3.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-800">
                        <Shield className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                        <span>{member.rank}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-xs text-slate-600">{member.division}</td>
                    <td className="py-3 px-3.5 text-xs text-slate-500">{member.specialty}</td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                      <span
                        className={
                          dutyVal > 0 ? 'font-semibold text-emerald-700' : 'text-slate-400'
                        }
                      >
                        {dutyVal}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                      <span
                        className={izinVal > 0 ? 'font-semibold text-sky-700' : 'text-slate-400'}
                      >
                        {izinVal}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums whitespace-nowrap">
                      <span
                        className={alpaVal > 0 ? 'font-semibold text-rose-700' : 'text-slate-400'}
                      >
                        {alpaVal}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-xs font-mono whitespace-nowrap">
                      {member.reqGaji ? (
                        dutyVal >= 3 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Sudah · ≥3 Duty</span>
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Sudah</span>
                            </span>
                            <div className="text-[11px] text-amber-600">Duty {dutyVal}/3</div>
                          </div>
                        )
                      ) : (
                        <span className="text-slate-400">Belum</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-end font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-emerald-700">
                        {formatRupiah(breakdown.netSalary)}
                      </div>
                      {breakdown.isTaxable ? (
                        <div className="text-[11px] text-amber-700">
                          Bruto {formatRupiah(breakdown.grossSalary)} · Pajak 15% -
                          {formatRupiah(breakdown.taxAmount)}
                        </div>
                      ) : breakdown.grossSalary > 0 ? (
                        <div className="text-[11px] text-slate-400">Bebas Pajak (&lt;4 Jt)</div>
                      ) : null}
                      {hasAdjustment && (
                        <div className="text-[11px] text-slate-500">
                          {member.bonusNum ? `+${formatRupiah(member.bonusNum)} ` : ''}
                          {member.potonganNum ? `-${formatRupiah(member.potonganNum)}` : ''}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
                <td colSpan={5} className="py-3 px-3.5">
                  Total ({filteredMembers.length} Anggota Ditampilkan · Cair Setiap{' '}
                  {SALARY_PAYOUT_CYCLE_WEEKS} Minggu)
                </td>
                <td className="py-3 px-3 text-center font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                  {filteredAttendanceSummary.duty}
                </td>
                <td className="py-3 px-3 text-center font-mono font-bold text-sky-700 tabular-nums whitespace-nowrap">
                  {filteredAttendanceSummary.izin}
                </td>
                <td className="py-3 px-3 text-center font-mono font-bold text-rose-700 tabular-nums whitespace-nowrap">
                  {filteredAttendanceSummary.alpa}
                </td>
                <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                  <div className="text-emerald-700">
                    {filteredSalarySummary.eligibleCount} Layak (≥3 Duty)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {filteredSalarySummary.reqGajiCount} centang Req Gaji
                  </div>
                </td>
                <td className="py-3 px-3.5 text-end font-mono tabular-nums whitespace-nowrap">
                  <div className="font-bold text-emerald-700">
                    Bersih: {formatRupiah(filteredSalarySummary.totalNetSalary)}
                  </div>
                  <div className="text-[11px] text-amber-700">
                    Pajak 15%: -{formatRupiah(filteredSalarySummary.totalTax)} · Bruto{' '}
                    {formatRupiah(filteredSalarySummary.totalSalary)}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700">
                    Layak Bersih: {formatRupiah(filteredSalarySummary.totalEligibleNetFiltered)}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((member) => {
            const breakdown = resolveMemberSalaryBreakdown(member);
            const dutyVal = getMemberDutyCount(member);
            const izinVal = getMemberIzinCount(member);
            const alpaVal = getMemberAlpaCount(member);
            return (
              <div
                key={member.id}
                onClick={() => triggerHaptic('tap')}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white p-5 hover:border-cyan-600/60 transition-colors flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500 tabular-nums">
                    <span>{member.badgeId}</span>
                    <span className="inline-flex items-center gap-1 text-cyan-700 font-semibold">
                      <Shield className="w-3.5 h-3.5" />
                      <span>{member.rank}</span>
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#0B1F3A] mt-2">{member.name}</h3>
                  <p className="text-xs font-medium text-slate-700 mt-1">{member.division}</p>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{member.specialty}</p>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-center font-mono">
                    <div>
                      <div className="text-[11px] text-slate-500">Duty</div>
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          dutyVal > 0 ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {dutyVal}
                      </div>
                    </div>
                    <div className="border-x border-slate-200/80">
                      <div className="text-[11px] text-slate-500">Izin</div>
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          izinVal > 0 ? 'text-sky-700' : 'text-slate-500'
                        }`}
                      >
                        {izinVal}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Alpa</div>
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          alpaVal > 0 ? 'text-rose-700' : 'text-slate-500'
                        }`}
                      >
                        {alpaVal}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3 flex items-start justify-between gap-2 text-xs font-mono">
                    <div>
                      <div>
                        <span className="font-semibold text-emerald-700 tabular-nums">
                          {formatRupiah(breakdown.netSalary)}
                        </span>
                        <span
                          className={`ms-2 ${
                            member.reqGaji
                              ? dutyVal >= 3
                                ? 'text-emerald-700'
                                : 'text-amber-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {member.reqGaji
                            ? dutyVal >= 3
                              ? '· Req & ≥3 Duty ✓'
                              : `· Req (Duty ${dutyVal}/3)`
                            : '· Belum Req'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {breakdown.isTaxable
                          ? `Bruto ${formatRupiah(breakdown.grossSalary)} · Pajak 15% -${formatRupiah(breakdown.taxAmount)}`
                          : 'Bebas Pajak · Cair per 3 Minggu'}
                      </div>
                    </div>
                    <span className="text-slate-500">{member.languages}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

