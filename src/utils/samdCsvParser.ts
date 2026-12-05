import type {
  AttendanceRecord,
  AttendanceStatus,
  DepartmentMember,
  DutyRecord,
  LanguageCode,
  MemberRankTier,
  PatientRecord,
  UrgencyLevel,
} from '../types/medical';

export const SALARY_PAYOUT_CYCLE_WEEKS = 3;
export const SALARY_TAX_THRESHOLD = 4_000_000;
export const SALARY_TAX_RATE = 0.15;

export interface MemberSalaryBreakdown {
  grossSalary: number;
  taxRatePct: number;
  taxAmount: number;
  netSalary: number;
  isTaxable: boolean;
}

export interface ParsedCsvImportResult {
  members: DepartmentMember[];
  attendanceRecords: AttendanceRecord[];
  dutyRecords: DutyRecord[];
  summary: {
    totalRows: number;
    hadirCount: number;
    izinCount: number;
    absenCount: number;
    reqGajiCount: number;
    eligibleSalaryCount: number;
    eligibleSalaryTotal: number;
    eligibleTaxTotal?: number;
    eligibleNetSalaryTotal?: number;
    allMembersSalaryTotal: number;
    allMembersTaxTotal?: number;
    allMembersNetSalaryTotal?: number;
    taxableMemberCount?: number;
    dateLabels: string[];
    gajiAwalTotal: number;
    potonganTotal: number;
    bonusTotal: number;
    totalSalaryReqGaji: number;
    totalNetSalaryReqGaji?: number;
    detectedFormat: 'samd_absensi' | 'generic_members';
  };
}

const MAX_ROWS = 2000;

export function parseCsvMatrix(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      if (rows.length >= MAX_ROWS) break;
    } else if (ch === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      if (rows.length >= MAX_ROWS) break;
    } else {
      currentField += ch;
    }
  }

  if ((currentField.length > 0 || currentRow.length > 0) && rows.length < MAX_ROWS) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

function cleanText(raw: string | undefined, maxLen = 120): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanRankLabel(raw: string | undefined): string {
  return cleanText(raw, 80)
    .replace(/^[🩺⚕️🚑🏥✨🔹🔸•]+/gu, '')
    .replace(/^〢+/g, '')
    .trim();
}

export function parseRupiahToNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const digits = raw.replace(/[^\d-]/g, '');
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function calculateSalaryTaxBreakdown(grossSalaryNum: number): MemberSalaryBreakdown {
  const grossSalary = Math.max(0, Math.round(Number.isFinite(grossSalaryNum) ? grossSalaryNum : 0));
  const isTaxable = grossSalary >= SALARY_TAX_THRESHOLD;
  const taxAmount = isTaxable ? Math.round(grossSalary * SALARY_TAX_RATE) : 0;
  const netSalary = Math.max(0, grossSalary - taxAmount);
  return {
    grossSalary,
    taxRatePct: isTaxable ? 15 : 0,
    taxAmount,
    netSalary,
    isTaxable,
  };
}

export function resolveMemberSalaryBreakdown(
  member: Pick<
    DepartmentMember,
    | 'totalSalaryNum'
    | 'gajiAwalNum'
    | 'bonusNum'
    | 'potonganNum'
    | 'totalSalary'
    | 'taxAmountNum'
    | 'netSalaryNum'
  >
): MemberSalaryBreakdown {
  let grossSalary = 0;
  if (typeof member.totalSalaryNum === 'number' && Number.isFinite(member.totalSalaryNum)) {
    grossSalary = Math.max(0, Math.round(member.totalSalaryNum));
  } else if (typeof member.gajiAwalNum === 'number' && Number.isFinite(member.gajiAwalNum)) {
    grossSalary = Math.max(
      0,
      Math.round(member.gajiAwalNum + (member.bonusNum ?? 0) - (member.potonganNum ?? 0))
    );
  } else if (member.totalSalary) {
    grossSalary = Math.max(0, parseRupiahToNumber(member.totalSalary));
  }
  return calculateSalaryTaxBreakdown(grossSalary);
}

function inferRankTier(rank: string): MemberRankTier {
  const r = rank.toLowerCase();
  if (
    r.includes('kepala rumah sakit') ||
    r.includes('wakil kepala') ||
    r.includes('direktur') ||
    r.includes('konsultan medis') ||
    r.includes('kepala ruangan') ||
    r.includes('commander') ||
    r.includes('director')
  ) {
    return 'command';
  }
  if (r.includes('dokter') || r.includes('spesialis') || r.includes('specialist')) {
    return 'specialist';
  }
  return 'paramedic';
}

function inferDivision(rank: string, tier: MemberRankTier): string {
  const r = rank.toLowerCase();
  if (
    r.includes('kepala rumah sakit') ||
    r.includes('wakil kepala') ||
    r.includes('konsultan medis') ||
    r.includes('direktur')
  ) {
    return 'Pimpinan Medis';
  }
  if (r.includes('kepala ruangan')) return 'Kepala Ruangan';
  if (tier === 'specialist' || r.includes('dokter')) return 'Dokter & Spesialis';
  if (r.includes('perawat')) return 'Keperawatan';
  if (r.includes('administrasi')) return 'Administrasi Medis';
  if (r.includes('import') || r.includes('belum masuk')) return 'Anggota Import';
  return 'EMS Tactical Response';
}

function inferSpecialty(rank: string): string {
  const r = rank.toLowerCase();
  if (r.includes('wakil kepala')) return 'Supervisi Eksekutif & Koordinasi Departemen';
  if (r.includes('konsultan')) return 'Konsultasi Klinis Lanjutan & Validasi AI';
  if (r.includes('kepala ruangan')) return 'Manajemen Bangsal & Shift Operasional';
  if (r.includes('gigi')) return 'Pelayanan Medis Dental & Oral';
  if (r.includes('saraf')) return 'Neurologi & Pemantauan Koherensi Saraf';
  if (r.includes('bedah')) return 'Tindakan Bedah & Trauma Akut';
  if (r.includes('perawat')) return 'Perawatan Pasien & Sinkronisasi Vital';
  if (r.includes('administrasi')) return 'Administrasi Pasien & Dokumentasi EHR';
  if (r.includes('belum masuk')) return 'Registrasi & Orientasi Awal EMS';
  return 'Operasional Lapangan & Respon Medis';
}

function mapDateColumnToIso(headerLabel: string, sheetStartDate?: string): string {
  const trimmed = cleanText(headerLabel, 20);
  const num = Number(trimmed);
  if (Number.isInteger(num) && num >= 1 && num <= 31) {
    if (sheetStartDate && /^\d{4}-\d{2}-\d{2}$/.test(sheetStartDate)) {
      const base = new Date(`${sheetStartDate}T00:00:00Z`);
      const startDay = base.getUTCDate();
      let year = base.getUTCFullYear();
      let month = base.getUTCMonth(); // 0-indexed
      if (num < startDay - 7) {
        month += 1;
        if (month > 11) {
          month = 0;
          year += 1;
        }
      }
      return `${year}-${String(month + 1).padStart(2, '0')}-${String(num).padStart(2, '0')}`;
    }
    if (num >= 24) {
      return `2026-11-${String(num).padStart(2, '0')}`;
    }
    return `2026-12-${String(num).padStart(2, '0')}`;
  }
  return trimmed || new Date().toISOString().slice(0, 10);
}

export function parseDepartmentCsv(
  csvText: string,
  options?: { sheetStartDate?: string }
): ParsedCsvImportResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new Error('File CSV kosong atau tidak memiliki baris data.');
  }

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(5, matrix.length); i++) {
    const normalized = matrix[i].map((c) => cleanText(c, 40).toUpperCase());
    if (normalized.includes('NAMA') || normalized.includes('NAME')) {
      headerRowIdx = i;
      break;
    }
  }

  const headerUpper = matrix[headerRowIdx].map((c) => cleanText(c, 40).toUpperCase());
  const noCol = headerUpper.findIndex((h) => h === 'NO' || h === 'NO.');
  const nameCol = headerUpper.findIndex((h) => h === 'NAMA' || h === 'NAME' || h === 'NAMA ANGGOTA');
  const reqGajiCol = headerUpper.findIndex((h) => h.includes('REQ GAJI'));
  const rankCol = headerUpper.findIndex(
    (h) => h === 'PANGKAT' || h === 'RANK' || h === 'JABATAN'
  );
  const divCol = headerUpper.findIndex((h) => h === 'DIVISI' || h === 'DIVISION');
  const statusCol = headerUpper.findIndex((h) => h === 'STATUS');

  if (nameCol === -1) {
    throw new Error('Kolom "NAMA" atau "NAME" tidak ditemukan pada header CSV.');
  }

  const nextRowUpper = (matrix[headerRowIdx + 1] ?? []).map((c) =>
    cleanText(c, 30).toUpperCase()
  );
  const hasSamdSubHeader =
    headerUpper.includes('TANGGAL') ||
    nextRowUpper.includes('DUTY') ||
    nextRowUpper.includes('ABSEN') ||
    nextRowUpper.includes('GAJI AWAL');

  const dataStartIdx = hasSamdSubHeader ? headerRowIdx + 2 : headerRowIdx + 1;

  const dateCols: Array<{ col: number; label: string }> = [];
  let dutyCol = -1;
  let cutiCol = -1;
  let absenCol = -1;
  let gajiAwalCol = -1;
  let potonganCol = -1;
  let bonusCol = -1;
  let totalSalaryCol = -1;

  if (hasSamdSubHeader) {
    const tanggalIdx = headerUpper.findIndex((h) => h === 'TANGGAL');
    const totalIdx = headerUpper.findIndex((h) => h === 'TOTAL');
    const salaryIdx = headerUpper.findIndex((h) => h === 'SALARY');

    const dateStart = tanggalIdx !== -1 ? tanggalIdx : 4;
    const dateEnd = totalIdx !== -1 ? totalIdx : Math.min(dateStart + 7, nextRowUpper.length);
    for (let c = dateStart; c < dateEnd; c++) {
      const label = cleanText(matrix[headerRowIdx + 1]?.[c], 20);
      if (label) {
        dateCols.push({ col: c, label });
      }
    }

    dutyCol = nextRowUpper.findIndex((h) => h === 'DUTY');
    cutiCol = nextRowUpper.findIndex((h) => h === 'CUTI');
    absenCol = nextRowUpper.findIndex((h) => h === 'ABSEN');
    gajiAwalCol = nextRowUpper.findIndex((h) => h === 'GAJI AWAL');
    potonganCol = nextRowUpper.findIndex((h) => h === 'POTONGAN');
    bonusCol = nextRowUpper.findIndex((h) => h === 'BONUS');
    if (salaryIdx !== -1) {
      for (let c = salaryIdx; c < nextRowUpper.length; c++) {
        if (nextRowUpper[c] === 'TOTAL') {
          totalSalaryCol = c;
          break;
        }
      }
    }
  }

  const members: DepartmentMember[] = [];
  const attendanceRecords: AttendanceRecord[] = [];
  const dutyRecords: DutyRecord[] = [];
  let hadirTotal = 0;
  let izinTotal = 0;
  let absenTotal = 0;
  let reqGajiTotal = 0;
  let eligibleSalaryCount = 0;
  let eligibleSalaryTotal = 0;
  let eligibleTaxTotal = 0;
  let eligibleNetSalaryTotal = 0;
  let allMembersSalaryTotal = 0;
  let allMembersTaxTotal = 0;
  let allMembersNetSalaryTotal = 0;
  let taxableMemberCount = 0;
  let gajiAwalTotal = 0;
  let potonganTotal = 0;
  let bonusTotal = 0;
  let totalSalaryReqGaji = 0;
  let totalNetSalaryReqGaji = 0;

  for (let r = dataStartIdx; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.length === 0) continue;

    const rawName = cleanText(row[nameCol], 100);
    if (!rawName) continue;

    const rawNo = noCol !== -1 ? cleanText(row[noCol], 16) : '';
    const isNumbered = /^\d+$/.test(rawNo);
    const numIndex = isNumbered ? Number(rawNo) : members.length + 1;

    let rawRank = rankCol !== -1 ? cleanRankLabel(row[rankCol]) : '';
    if (!rawRank && dateCols.length > 0) {
      const fallbackCell = cleanRankLabel(row[dateCols[0].col]);
      if (fallbackCell && !['✅', '❌', '📝'].includes(fallbackCell)) {
        rawRank = fallbackCell;
      }
    }
    const rank = rawRank || 'Import';
    const rankTier = inferRankTier(rank);
    const division =
      (divCol !== -1 ? cleanText(row[divCol], 80) : '') || inferDivision(rank, rankTier);

    const reqGajiVal = reqGajiCol !== -1 ? cleanText(row[reqGajiCol], 10) : '';
    const reqGajiUpper = reqGajiVal.toUpperCase();
    const reqGaji =
      reqGajiVal === '✅' ||
      reqGajiVal === '✓' ||
      reqGajiVal === '☑' ||
      reqGajiUpper === 'YES' ||
      reqGajiUpper === 'TRUE' ||
      reqGajiUpper === 'YA' ||
      reqGajiUpper === 'SUDAH';
    if (reqGaji) reqGajiTotal++;

    const dailyAttendance: Record<string, string> = {};
    let memberHadirDays = 0;
    let memberIzinDays = 0;
    let memberAbsenDays = 0;

    const badgeId = isNumbered ? `SAMD-${String(numIndex).padStart(3, '0')}` : 'SAMD-CALON';
    const memberId = isNumbered ? `mem-csv-${numIndex}` : `mem-csv-row-${r}`;

    for (const d of dateCols) {
      const mark = cleanText(row[d.col], 20);
      if (mark === '✅' || mark === '❌' || mark === '📝') {
        dailyAttendance[d.label] = mark;
        const isoDate = mapDateColumnToIso(d.label, options?.sheetStartDate);
        let status: AttendanceStatus = 'HADIR';
        if (mark === '✅') {
          status = 'HADIR';
          memberHadirDays++;
          hadirTotal++;
        } else if (mark === '📝') {
          status = 'IZIN';
          memberIzinDays++;
          izinTotal++;
        } else if (mark === '❌') {
          status = 'ABSEN';
          memberAbsenDays++;
          absenTotal++;
        }

        attendanceRecords.push({
          id: `att-csv-${isNumbered ? numIndex : `row${r}`}-${d.label}`,
          date: isoDate,
          memberId,
          badgeId,
          memberName: rawName,
          rank,
          shift: `Shift Tanggal ${d.label}`,
          checkIn: status === 'HADIR' ? '08:00' : '—',
          checkOut: status === 'HADIR' ? '16:00' : '—',
          status,
          notes: `Impor CSV (${mark}) · Req Gaji: ${reqGaji ? 'Sudah' : 'Belum'}`,
        });
      }
    }

    const csvDutyCount = dutyCol !== -1 ? Number(cleanText(row[dutyCol], 10)) || 0 : 0;
    const csvCutiCount = cutiCol !== -1 ? Number(cleanText(row[cutiCol], 10)) || 0 : 0;
    const csvAbsenCount = absenCol !== -1 ? Number(cleanText(row[absenCol], 10)) || 0 : 0;

    const effectiveDutyCount = Math.max(csvDutyCount, memberHadirDays);
    const effectiveCutiCount = Math.max(csvCutiCount, memberIzinDays);
    const effectiveAbsenCount = Math.max(csvAbsenCount, memberAbsenDays);

    const gajiAwalNum = gajiAwalCol !== -1 ? parseRupiahToNumber(row[gajiAwalCol]) : 0;
    const potonganNum = potonganCol !== -1 ? parseRupiahToNumber(row[potonganCol]) : 0;
    const bonusNum = bonusCol !== -1 ? parseRupiahToNumber(row[bonusCol]) : 0;
    const totalSalary =
      totalSalaryCol !== -1 ? cleanText(row[totalSalaryCol], 32) : undefined;
    const totalSalaryNum =
      totalSalaryCol !== -1
        ? parseRupiahToNumber(row[totalSalaryCol])
        : Math.max(0, gajiAwalNum - potonganNum + bonusNum);
    const salaryBreakdown = calculateSalaryTaxBreakdown(totalSalaryNum);

    allMembersSalaryTotal += salaryBreakdown.grossSalary;
    allMembersTaxTotal += salaryBreakdown.taxAmount;
    allMembersNetSalaryTotal += salaryBreakdown.netSalary;
    if (salaryBreakdown.isTaxable) {
      taxableMemberCount++;
    }

    if (reqGaji) {
      gajiAwalTotal += gajiAwalNum;
      potonganTotal += potonganNum;
      bonusTotal += bonusNum;
      totalSalaryReqGaji += salaryBreakdown.grossSalary;
      totalNetSalaryReqGaji += salaryBreakdown.netSalary;
      if (effectiveDutyCount >= 3) {
        eligibleSalaryCount++;
        eligibleSalaryTotal += salaryBreakdown.grossSalary;
        eligibleTaxTotal += salaryBreakdown.taxAmount;
        eligibleNetSalaryTotal += salaryBreakdown.netSalary;
      }
    }

    const hasBelumMasukMarker = dateCols.some((d) =>
      cleanText(row[d.col], 40).toUpperCase().includes('BELUM MASUK EMS')
    );

    let derivedStatus = statusCol !== -1 ? cleanText(row[statusCol], 30) : '';
    if (!derivedStatus) {
      if (rank.toLowerCase().includes('belum masuk') || hasBelumMasukMarker) {
        derivedStatus = 'Belum Masuk EMS';
      } else if (effectiveDutyCount > 0) {
        derivedStatus = 'On Duty';
      } else if (effectiveCutiCount > 0) {
        derivedStatus = 'Izin';
      } else {
        derivedStatus = 'Standby';
      }
    }

    members.push({
      id: memberId,
      badgeId,
      name: rawName,
      rank,
      rankTier,
      division,
      specialty: inferSpecialty(rank),
      languages: 'ID · EN',
      status: derivedStatus,
      reqGaji,
      dutyCount: effectiveDutyCount,
      cutiCount: effectiveCutiCount,
      absenCount: effectiveAbsenCount,
      totalSalary,
      gajiAwalNum,
      potonganNum,
      bonusNum,
      totalSalaryNum: salaryBreakdown.grossSalary,
      taxAmountNum: salaryBreakdown.taxAmount,
      netSalaryNum: salaryBreakdown.netSalary,
      dailyAttendance: Object.keys(dailyAttendance).length > 0 ? dailyAttendance : undefined,
    });

    if (effectiveDutyCount > 0) {
      const effectiveShifts = effectiveDutyCount;
      dutyRecords.push({
        id: `duty-csv-${numIndex}`,
        memberId,
        badgeId,
        memberName: rawName,
        rank,
        sector: division,
        shift: 'Shift Operasional SAMD',
        startedAt: `${options?.sheetStartDate || '2026-11-29'} 08:00`,
        endedAt: memberHadirDays > 0 ? 'Berlangsung' : `${options?.sheetStartDate || '2026-11-30'} 16:00`,
        durationHours: Number((effectiveShifts * 8).toFixed(1)),
        patientsHandled: effectiveShifts * 3,
        dutyState: memberHadirDays > 0 ? 'ACTIVE' : 'COMPLETED',
        summary: `Sinkronisasi CSV: ${effectiveShifts} sesi hadir / duty tercatat.`,
      });
    }
  }

  if (members.length === 0) {
    throw new Error('Tidak ada baris anggota valid yang dapat dibaca dari file CSV.');
  }

  attendanceRecords.sort((a, b) => {
    const score = (s: AttendanceStatus) => (s === 'HADIR' ? 0 : s === 'IZIN' ? 1 : 2);
    if (score(a.status) !== score(b.status)) return score(a.status) - score(b.status);
    return b.date.localeCompare(a.date);
  });

  return {
    members,
    attendanceRecords,
    dutyRecords,
    summary: {
      totalRows: members.length,
      hadirCount: hadirTotal,
      izinCount: izinTotal,
      absenCount: absenTotal,
      reqGajiCount: reqGajiTotal,
      eligibleSalaryCount,
      eligibleSalaryTotal,
      eligibleTaxTotal,
      eligibleNetSalaryTotal,
      allMembersSalaryTotal,
      allMembersTaxTotal,
      allMembersNetSalaryTotal,
      taxableMemberCount,
      dateLabels: dateCols.map((d) => d.label),
      gajiAwalTotal,
      potonganTotal,
      bonusTotal,
      totalSalaryReqGaji,
      totalNetSalaryReqGaji,
      detectedFormat: hasSamdSubHeader ? 'samd_absensi' : 'generic_members',
    },
  };
}

export function detectCsvTarget(csvText: string): 'patients' | 'members' {
  const matrix = parseCsvMatrix(csvText);
  const sampleHeaders = matrix
    .slice(0, 4)
    .flat()
    .map((c) => cleanText(c, 40).toUpperCase());

  const hasPatientCols =
    sampleHeaders.some((h) =>
      ['UMUR', 'AGE', 'GOL_DARAH', 'BLOOD_TYPE', 'RUANG', 'WARD', 'NAMA PASIEN'].includes(h)
    ) && !sampleHeaders.includes('PANGKAT');

  return hasPatientCols ? 'patients' : 'members';
}

export function parsePatientsCsv(csvText: string): PatientRecord[] {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new Error('CSV pasien kosong atau tidak memiliki baris data.');
  }

  let headerIdx = 0;
  for (let i = 0; i < Math.min(4, matrix.length); i++) {
    const upper = matrix[i].map((c) => cleanText(c, 40).toUpperCase());
    if (
      upper.includes('NAMA') ||
      upper.includes('NAME') ||
      upper.includes('NAMA PASIEN') ||
      upper.includes('FULL NAME')
    ) {
      headerIdx = i;
      break;
    }
  }

  const headers = matrix[headerIdx].map((c) => cleanText(c, 40).toUpperCase());
  const nameCol = headers.findIndex((h) =>
    ['NAMA', 'NAME', 'NAMA PASIEN', 'FULL NAME', 'FULLNAME'].includes(h)
  );
  if (nameCol === -1) {
    throw new Error('Kolom nama pasien (NAMA / NAMA PASIEN / FULL NAME) tidak ditemukan.');
  }

  const ageCol = headers.findIndex((h) => ['UMUR', 'AGE', 'USIA'].includes(h));
  const genderCol = headers.findIndex((h) => ['GENDER', 'JENIS KELAMIN', 'JK'].includes(h));
  const bloodCol = headers.findIndex((h) =>
    ['GOL_DARAH', 'GOL DARAH', 'BLOOD', 'BLOOD_TYPE', 'BLOOD TYPE'].includes(h)
  );
  const wardCol = headers.findIndex((h) => ['RUANG', 'WARD', 'UNIT', 'BANGSAL'].includes(h));
  const allergyCol = headers.findIndex((h) => ['ALERGI', 'ALLERGIES', 'ALLERGY'].includes(h));
  const notesCol = headers.findIndex((h) =>
    ['CATATAN', 'NOTES', 'CLINICAL NOTES', 'KELUHAN'].includes(h)
  );
  const triageCol = headers.findIndex((h) => ['TRIASE', 'TRIAGE', 'STATUS', 'URGENSI'].includes(h));
  const langCol = headers.findIndex((h) => ['BAHASA', 'LANGUAGE', 'LANG'].includes(h));

  const now = new Date();
  const timeLabel = now.toTimeString().slice(0, 5);
  const imported: PatientRecord[] = [];

  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.length === 0) continue;
    const fullName = cleanText(row[nameCol], 100);
    if (!fullName) continue;

    const rawAge = ageCol !== -1 ? Number(cleanText(row[ageCol], 8)) : 35;
    const age = Number.isFinite(rawAge) ? Math.max(0, Math.min(130, rawAge)) : 35;

    const rawGender = genderCol !== -1 ? cleanText(row[genderCol], 12).toUpperCase() : 'F';
    const gender: 'F' | 'M' | 'X' =
      rawGender.startsWith('M') || rawGender.startsWith('L')
        ? 'M'
        : rawGender.startsWith('X')
          ? 'X'
          : 'F';

    const bloodType = (bloodCol !== -1 ? cleanText(row[bloodCol], 6) : '') || 'O+';
    const ward =
      (wardCol !== -1 ? cleanText(row[wardCol], 80) : '') || 'AI Triage Intake Unit';

    const allergies =
      allergyCol !== -1
        ? cleanText(row[allergyCol], 150)
            .split(/[;|]/)
            .map((a) => a.trim())
            .filter(Boolean)
        : [];

    const clinicalNotes =
      (notesCol !== -1 ? cleanText(row[notesCol], 320) : '') ||
      'Registrasi pasien melalui impor CSV Portal Atasan.';

    const rawTriage = triageCol !== -1 ? cleanText(row[triageCol], 20).toUpperCase() : 'ROUTINE';
    const validUrgencies: UrgencyLevel[] = ['ROUTINE', 'PRIORITY', 'URGENT', 'CRITICAL'];
    const triageStatus: UrgencyLevel = validUrgencies.includes(rawTriage as UrgencyLevel)
      ? (rawTriage as UrgencyLevel)
      : 'ROUTINE';

    const rawLang = langCol !== -1 ? cleanText(row[langCol], 8).toLowerCase() : 'id';
    const preferredLanguage: LanguageCode = (
      ['id', 'en', 'ja', 'ar', 'es', 'fr'].includes(rawLang) ? rawLang : 'id'
    ) as LanguageCode;

    imported.push({
      id: `pat-csv-${Date.now()}-${r}`,
      mrn: `HSMD-2026-${String(1000 + ((r * 37) % 8999))}`,
      fullName,
      age,
      gender,
      bloodType,
      preferredLanguage,
      ward,
      triageStatus,
      attendingPhysician: 'Dr. Arjuna Pratama, Sp.EM',
      allergies,
      clinicalNotes,
      vitals: {
        heartRateBpm: 78,
        bloodPressureSys: 120,
        bloodPressureDia: 78,
        spo2Pct: 98,
        tempC: 36.7,
        respiratoryRate: 16,
        neuralCoherenceHz: 11.4,
      },
      vitalsHistory: [{ time: timeLabel, heartRateBpm: 78, spo2Pct: 98 }],
      diagnoses: [],
      lastSyncedAt: now.toISOString(),
    });
  }

  if (imported.length === 0) {
    throw new Error('Tidak ada baris pasien valid yang dapat dibaca dari file CSV.');
  }

  return imported;
}
