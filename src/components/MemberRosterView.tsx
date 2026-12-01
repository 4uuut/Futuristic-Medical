import React, { useMemo, useState } from 'react';
import { LayoutGrid, List, Plus, Search, Shield, UserCheck } from 'lucide-react';
import type { DepartmentMember, MemberRankTier } from '../types/medical';
import type { TranslationBundle } from '../i18n/translations';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';

interface MemberRosterViewProps {
  members: DepartmentMember[];
  onMemberAdded: (member: DepartmentMember) => void;
  t: TranslationBundle;
}

export const MemberRosterView: React.FC<MemberRosterViewProps> = ({
  members,
  onMemberAdded,
  t,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | MemberRankTier>('all');
  const [rankFilter, setRankFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');
  const [query, setQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [rank, setRank] = useState('Perawat Umum');
  const [rankTier, setRankTier] = useState<MemberRankTier>('paramedic');
  const [division, setDivision] = useState('Keperawatan & Layanan Medis');
  const [specialty, setSpecialty] = useState('Perawatan Pasien & Sinkronisasi Vital');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (tierFilter !== 'all' && m.rankTier !== tierFilter) return false;
      if (rankFilter !== 'ALL' && m.rank !== rankFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.rank.toLowerCase().includes(q) ||
        m.badgeId.toLowerCase().includes(q) ||
        m.division.toLowerCase().includes(q)
      );
    });
  }, [members, query, rankFilter, tierFilter]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !rank.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          rank: rank.trim(),
          rankTier,
          division: division.trim(),
          specialty: specialty.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add member');
      triggerHaptic('confirm');
      onMemberAdded(data.member);
      setName('');
      setShowAddForm(false);
    } catch (err) {
      triggerHaptic('alert');
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add member.');
    } finally {
      setSubmitting(false);
    }
  };

  const tierTabs: Array<{ id: 'all' | MemberRankTier; label: string }> = [
    { id: 'all', label: `${t.members.filterAll} (${counts.total})` },
    { id: 'command', label: `${t.members.filterCommand} (${counts.command})` },
    { id: 'specialist', label: `${t.members.filterSpecialist} (${counts.specialist})` },
    { id: 'paramedic', label: `${t.members.filterParamedic} (${counts.paramedic})` },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            {t.members.title}
          </h2>
          <div className="mt-3 h-0.5 w-16 bg-amber-500" />
          <p className="text-sm text-slate-600 mt-3 max-w-2xl">{t.members.subtitle}</p>
        </div>

        <HapticButton
          haptic="confirm"
          onClick={() => setShowAddForm((s) => !s)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-medium hover:bg-[#13325c] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t.members.addMember}</span>
        </HapticButton>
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

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900">{t.members.addFormTitle}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.members.colName}
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama Anggota (username)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.members.colRank}
              </label>
              <input
                required
                value={rank}
                onChange={(e) => setRank(e.target.value)}
                placeholder="Kepala Ruangan / Perawat / Import"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.members.tierLabel}
              </label>
              <select
                value={rankTier}
                onChange={(e) => setRankTier(e.target.value as MemberRankTier)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              >
                <option value="command">{t.members.filterCommand}</option>
                <option value="specialist">{t.members.filterSpecialist}</option>
                <option value="paramedic">{t.members.filterParamedic}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.members.colDivision}
              </label>
              <input
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {t.members.colSpecialty}
            </label>
            <input
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            <HapticButton
              haptic="tap"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
            >
              {t.records.cancel}
            </HapticButton>
            <HapticButton
              type="submit"
              haptic="confirm"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-cyan-600 text-white text-sm font-medium hover:bg-cyan-700"
            >
              {t.members.saveMember}
            </HapticButton>
          </div>
        </form>
      )}

      {/* Filter Segmented Bar, Rank Filter, View Toggle & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.members.searchPlaceholder}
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
      {viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-start border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 text-start">ID</th>
                <th className="py-3 px-4 text-start">{t.members.colName}</th>
                <th className="py-3 px-4 text-start">{t.members.colRank}</th>
                <th className="py-3 px-4 text-start">{t.members.colDivision}</th>
                <th className="py-3 px-4 text-start">Duty / Absen</th>
                <th className="py-3 px-4 text-start">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMembers.map((member) => (
                <tr
                  key={member.id}
                  onClick={() => triggerHaptic('tap')}
                  className="hover:bg-slate-50/80 cursor-pointer"
                >
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {member.badgeId}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#0B1F3A]">{member.name}</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-800">
                      <Shield className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                      <span>{member.rank}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{member.division}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                    {typeof member.dutyCount === 'number'
                      ? `Duty ${member.dutyCount} · Cuti ${member.cutiCount ?? 0} · Absen ${member.absenCount ?? 0}`
                      : '—'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        member.status === 'On Duty'
                          ? 'text-emerald-700'
                          : member.status === 'Izin'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{member.status}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((member) => (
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

              <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-xs text-slate-500 font-mono">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-sans font-medium">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{member.status}</span>
                </span>
                <span>
                  {typeof member.dutyCount === 'number'
                    ? `Duty ${member.dutyCount} · ${member.languages}`
                    : member.languages}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
