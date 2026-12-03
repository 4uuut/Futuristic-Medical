import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  ActivityLogEntry,
  AttendanceRecord,
  CsvBatchRecord,
  DepartmentMember,
  DutyRecord,
  PublicInfoHubData,
  SiteConfigOverride,
} from './types/medical';
import type { ParsedCsvImportResult } from './utils/samdCsvParser';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'bisma4qmal7@gmail.com',
  'hpopporeno84g@gmail.com',
];
const CHUNK_SIZE = 120;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export interface CloudAdminAccessResult {
  isAdmin: boolean;
  isBootstrapped: boolean;
  resolvedEmail: string;
  missingVerifiedEmailClaim: boolean;
}

export function getResolvedCloudUserEmail(user: User | null, claimEmail?: unknown): string {
  if (!user) return '';
  const fromClaim = typeof claimEmail === 'string' ? claimEmail.trim() : '';
  const fromRoot = typeof user.email === 'string' ? user.email.trim() : '';
  const fromProvider =
    user.providerData?.find((provider) => typeof provider?.email === 'string' && provider.email.trim().length > 0)?.email?.trim() ||
    '';
  return (fromClaim || fromRoot || fromProvider).toLowerCase();
}

async function ensureVerifiedCloudUser(): Promise<User | null> {
  const user = auth.currentUser;
  if (!user) return null;
  if (user.emailVerified) return user;
  try {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult.claims.email_verified === true) {
      return user;
    }
  } catch {
    // ignore token read failures
  }
  return null;
}

export async function signInCloudSyncWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    try {
      await cred.user.reload();
      await cred.user.getIdTokenResult(true);
    } catch {
      // ignore reload/token refresh warnings and inspect current user state downstream
    }
    return auth.currentUser || cred.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const message = err instanceof Error ? err.message : String(err);
    if (code === 'auth/unauthorized-domain' || message.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(
        `Domain "${host}" belum terdaftar di Firebase Auth. Buka Firebase Console (project: ${firebaseConfig.projectId}) → Authentication → Settings → Authorized domains → Add domain "${host}".`
      );
    }
    if (code === 'auth/popup-blocked' || message.includes('auth/popup-blocked')) {
      throw new Error('Popup login Google diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
    }
    throw err;
  }
}

export async function signOutCloudSync(): Promise<void> {
  await signOut(auth);
}

export async function checkCloudAdminAccess(user: User | null): Promise<CloudAdminAccessResult> {
  if (!user) {
    return {
      isAdmin: false,
      isBootstrapped: false,
      resolvedEmail: '',
      missingVerifiedEmailClaim: false,
    };
  }

  let claimEmail: unknown = undefined;
  let claimVerified = false;
  try {
    const tokenResult = await user.getIdTokenResult(true);
    claimEmail = tokenResult.claims.email;
    claimVerified = tokenResult.claims.email_verified === true;
  } catch {
    // fallback to cached user fields
  }

  const resolvedEmail = getResolvedCloudUserEmail(user, claimEmail);
  const tokenEmail = typeof claimEmail === 'string' ? claimEmail.trim().toLowerCase() : (user.email || '').trim().toLowerCase();
  const isVerified = Boolean(claimVerified || user.emailVerified);

  if (!isVerified || !tokenEmail) {
    return {
      isAdmin: false,
      isBootstrapped: false,
      resolvedEmail,
      missingVerifiedEmailClaim: true,
    };
  }

  if (BOOTSTRAPPED_ADMIN_EMAILS.includes(tokenEmail)) {
    return {
      isAdmin: true,
      isBootstrapped: true,
      resolvedEmail: tokenEmail,
      missingVerifiedEmailClaim: false,
    };
  }

  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return {
      isAdmin: snap.exists(),
      isBootstrapped: false,
      resolvedEmail: tokenEmail,
      missingVerifiedEmailClaim: false,
    };
  } catch (error) {
    // Non-admins querying their own missing doc might hit missing doc; treat permission errors as non-admin cleanly
    console.warn(`Admin registry check at ${path}:`, error);
    return {
      isAdmin: false,
      isBootstrapped: false,
      resolvedEmail: tokenEmail,
      missingVerifiedEmailClaim: false,
    };
  }
}

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 78);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function chunkArray<T>(items: T[], size = CHUNK_SIZE): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') return Date.parse(val) || 0;
  return 0;
}

function timestampToIso(val: unknown): string {
  const ms = timestampToMs(val);
  return ms ? new Date(ms).toISOString() : new Date().toISOString();
}

export interface CloudPublicMeta {
  syncVersion: number;
  memberChunkCount: number;
  attendanceChunkCount: number;
  dutyChunkCount: number;
  totalMembers: number;
  lastFileName: string;
  lastPeriodLabel: string;
  lastSummary: ParsedCsvImportResult['summary'] | null;
  updatedBy: string;
  updatedAtMs: number;
}

async function fetchRosterChunks(
  kind: 'members' | 'attendance' | 'duties',
  count: number
): Promise<unknown[]> {
  if (count <= 0) return [];
  const reads = Array.from({ length: count }, async (_unused, idx) => {
    const chunkId = `${kind}_${idx}`;
    const docPath = `samd_roster_chunks/${chunkId}`;
    try {
      const snap = await getDocFromServer(doc(db, 'samd_roster_chunks', chunkId));
      if (!snap.exists()) return [];
      const data = snap.data();
      return Array.isArray(data.items) ? data.items : [];
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  });
  const results = await Promise.all(reads);
  return results.flat();
}

export function subscribePublicCloudSync(callbacks: {
  onRosterSynced?: (payload: {
    members: DepartmentMember[];
    attendanceRecords: AttendanceRecord[];
    dutyRecords: DutyRecord[];
    meta: CloudPublicMeta;
  }) => void;
  onSiteConfigSynced?: (config: SiteConfigOverride, updatedAtMs: number) => void;
  onPublicHubSynced?: (hub: PublicInfoHubData, updatedAtMs: number) => void;
  onError?: (err: Error) => void;
}): () => void {
  let active = true;
  let lastVersionHandled = 0;
  let lastMetaTsHandled = 0;

  const unsubMeta = onSnapshot(
    doc(db, 'samd_public_meta', 'current'),
    async (snap) => {
      if (!active || !snap.exists()) return;
      const data = snap.data();
      const syncVersion = Number(data.syncVersion) || 1;
      const updatedAtMs = timestampToMs(data.updatedAt) || Date.now();
      if (syncVersion === lastVersionHandled && updatedAtMs <= lastMetaTsHandled) {
        return;
      }

      const memberChunkCount = Number(data.memberChunkCount) || 0;
      const attendanceChunkCount = Number(data.attendanceChunkCount) || 0;
      const dutyChunkCount = Number(data.dutyChunkCount) || 0;

      try {
        const [rawMembers, rawAtt, rawDuties] = await Promise.all([
          fetchRosterChunks('members', memberChunkCount),
          fetchRosterChunks('attendance', attendanceChunkCount),
          fetchRosterChunks('duties', dutyChunkCount),
        ]);
        if (!active) return;
        lastVersionHandled = syncVersion;
        lastMetaTsHandled = updatedAtMs;
        callbacks.onRosterSynced?.({
          members: rawMembers as DepartmentMember[],
          attendanceRecords: rawAtt as AttendanceRecord[],
          dutyRecords: rawDuties as DutyRecord[],
          meta: {
            syncVersion,
            memberChunkCount,
            attendanceChunkCount,
            dutyChunkCount,
            totalMembers: Number(data.totalMembers) || rawMembers.length,
            lastFileName: String(data.lastFileName || ''),
            lastPeriodLabel: String(data.lastPeriodLabel || ''),
            lastSummary: (data.lastSummary as ParsedCsvImportResult['summary']) || null,
            updatedBy: String(data.updatedBy || 'Portal Atasan'),
            updatedAtMs,
          },
        });
      } catch (err) {
        if (active && callbacks.onError) {
          callbacks.onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'samd_public_meta/current');
      } catch (err) {
        if (active && callbacks.onError) {
          callbacks.onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    }
  );

  const unsubSiteConfig = onSnapshot(
    doc(db, 'samd_site_config', 'current'),
    (snap) => {
      if (!active || !snap.exists()) return;
      const d = snap.data();
      const updatedAtMs = timestampToMs(d.updatedAt) || Date.now();
      callbacks.onSiteConfigSynced?.(
        {
          departmentName: String(d.departmentName ?? ''),
          heroTitle: String(d.heroTitle ?? ''),
          heroTagline: String(d.heroTagline ?? ''),
          heroMission: String(d.heroMission ?? ''),
          portalHeading: String(d.portalHeading ?? ''),
          announcementTitle: String(d.announcementTitle ?? ''),
          announcementBody: String(d.announcementBody ?? ''),
          alertStatus: (['NORMAL', 'SIAGA', 'DARURAT'].includes(String(d.alertStatus))
            ? d.alertStatus
            : 'NORMAL') as SiteConfigOverride['alertStatus'],
          updatedAt: timestampToIso(d.updatedAt),
          updatedBy: String(d.updatedBy ?? 'System'),
        },
        updatedAtMs
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'samd_site_config/current');
      } catch (err) {
        if (active && callbacks.onError) {
          callbacks.onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    }
  );

  const unsubPublicHub = onSnapshot(
    doc(db, 'samd_public_hub', 'current'),
    (snap) => {
      if (!active || !snap.exists()) return;
      const d = snap.data();
      const updatedAtMs = timestampToMs(d.updatedAt) || Date.now();
      callbacks.onPublicHubSynced?.(
        {
          news: Array.isArray(d.news) ? d.news : [],
          serviceFees: Array.isArray(d.serviceFees) ? d.serviceFees : [],
          emergencyContacts: Array.isArray(d.emergencyContacts) ? d.emergencyContacts : [],
          regulations: Array.isArray(d.regulations) ? d.regulations : [],
          recruitment: (d.recruitment as PublicInfoHubData['recruitment']) || {
            status: 'DIBUKA',
            batchLabel: '',
            deadlineLabel: '',
            generalRequirements: '',
            positions: [],
          },
          updatedAt: timestampToIso(d.updatedAt),
          updatedBy: String(d.updatedBy ?? 'System'),
        },
        updatedAtMs
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'samd_public_hub/current');
      } catch (err) {
        if (active && callbacks.onError) {
          callbacks.onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    }
  );

  return () => {
    active = false;
    unsubMeta();
    unsubSiteConfig();
    unsubPublicHub();
  };
}

export function subscribeAdminCloudSync(
  user: User,
  isBootstrapped: boolean,
  callbacks: {
    onBatchesSynced?: (batches: CsvBatchRecord[]) => void;
    onLogsSynced?: (logs: ActivityLogEntry[]) => void;
    onError?: (err: Error) => void;
  }
): () => void {
  const batchesQuery = isBootstrapped
    ? query(collection(db, 'samd_csv_batches'), orderBy('createdAt', 'desc'), limit(6))
    : query(
        collection(db, 'samd_csv_batches'),
        where('ownerUid', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(6)
      );

  const logsQuery = isBootstrapped
    ? query(collection(db, 'samd_activity_logs'), orderBy('createdAt', 'desc'), limit(30))
    : query(
        collection(db, 'samd_activity_logs'),
        where('ownerUid', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      );

  const unsubBatches = onSnapshot(
    batchesQuery,
    (snapshot) => {
      const batches: CsvBatchRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          fileName: String(data.fileName || ''),
          periodLabel: String(data.periodLabel || ''),
          sheetStartDate: String(data.sheetStartDate || ''),
          rowCount: Number(data.rowCount) || 0,
          uploadedBy: String(data.uploadedBy || ''),
          uploadedAt: String(data.uploadedAt || ''),
          mode: data.mode === 'merge' ? 'merge' : 'replace',
        };
      });
      callbacks.onBatchesSynced?.(batches);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'samd_csv_batches');
      } catch (err) {
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  const unsubLogs = onSnapshot(
    logsQuery,
    (snapshot) => {
      const logs: ActivityLogEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          timestamp: String(data.timestamp || ''),
          actor: String(data.actor || ''),
          action: String(data.action || ''),
          detail: String(data.detail || ''),
        };
      });
      callbacks.onLogsSynced?.(logs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'samd_activity_logs');
      } catch (err) {
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  return () => {
    unsubBatches();
    unsubLogs();
  };
}

async function commitOperationsInBatches(
  operations: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  targetPath: string
): Promise<void> {
  const BATCH_LIMIT = 350;
  for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
    const slice = operations.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const op of slice) {
      op(batch);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, targetPath);
    }
  }
}

export async function publishRosterToFirestore(params: {
  members: DepartmentMember[];
  attendanceRecords: AttendanceRecord[];
  dutyRecords: DutyRecord[];
  lastFileName: string;
  lastPeriodLabel: string;
  lastSummary: ParsedCsvImportResult['summary'] | null;
  updatedBy: string;
  csvBatchMeta?: CsvBatchRecord;
  prevSnapshot?: {
    members: DepartmentMember[];
    attendanceRecords: AttendanceRecord[];
    dutyRecords: DutyRecord[];
  };
  activityLog?: ActivityLogEntry;
}): Promise<number> {
  const user = await ensureVerifiedCloudUser();
  if (!user) {
    throw new Error('Silakan masuk dengan Google Cloud Sync terlebih dahulu agar data tersinkron ke Vercel.');
  }

  let prevMetaVersion = 0;
  let prevMemberChunkCount = 0;
  let prevAttendanceChunkCount = 0;
  let prevDutyChunkCount = 0;

  try {
    const metaSnap = await getDocFromServer(doc(db, 'samd_public_meta', 'current'));
    if (metaSnap.exists()) {
      const m = metaSnap.data();
      prevMetaVersion = Number(m.syncVersion) || 0;
      prevMemberChunkCount = Number(m.memberChunkCount) || 0;
      prevAttendanceChunkCount = Number(m.attendanceChunkCount) || 0;
      prevDutyChunkCount = Number(m.dutyChunkCount) || 0;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'samd_public_meta/current');
  }

  const nextVersion = prevMetaVersion + 1;
  const memberChunks = chunkArray(params.members, CHUNK_SIZE);
  const attChunks = chunkArray(params.attendanceRecords, CHUNK_SIZE);
  const dutyChunks = chunkArray(params.dutyRecords, CHUNK_SIZE);

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  memberChunks.forEach((items, idx) => {
    const chunkId = `members_${idx}`;
    ops.push((b) =>
      b.set(doc(db, 'samd_roster_chunks', chunkId), {
        isPublic: true,
        kind: 'members',
        chunkIndex: idx,
        syncVersion: nextVersion,
        items: stripUndefined(items).slice(0, 200),
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      })
    );
  });
  for (let i = memberChunks.length; i < prevMemberChunkCount; i++) {
    ops.push((b) => b.delete(doc(db, 'samd_roster_chunks', `members_${i}`)));
  }

  attChunks.forEach((items, idx) => {
    const chunkId = `attendance_${idx}`;
    ops.push((b) =>
      b.set(doc(db, 'samd_roster_chunks', chunkId), {
        isPublic: true,
        kind: 'attendance',
        chunkIndex: idx,
        syncVersion: nextVersion,
        items: stripUndefined(items).slice(0, 200),
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      })
    );
  });
  for (let i = attChunks.length; i < prevAttendanceChunkCount; i++) {
    ops.push((b) => b.delete(doc(db, 'samd_roster_chunks', `attendance_${i}`)));
  }

  dutyChunks.forEach((items, idx) => {
    const chunkId = `duties_${idx}`;
    ops.push((b) =>
      b.set(doc(db, 'samd_roster_chunks', chunkId), {
        isPublic: true,
        kind: 'duties',
        chunkIndex: idx,
        syncVersion: nextVersion,
        items: stripUndefined(items).slice(0, 200),
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      })
    );
  });
  for (let i = dutyChunks.length; i < prevDutyChunkCount; i++) {
    ops.push((b) => b.delete(doc(db, 'samd_roster_chunks', `duties_${i}`)));
  }

  if (params.csvBatchMeta && params.prevSnapshot) {
    const safeBatchId = sanitizeId(params.csvBatchMeta.id, 'batch');
    const prevMemChunks = chunkArray(params.prevSnapshot.members, CHUNK_SIZE);
    const prevAttChunks = chunkArray(params.prevSnapshot.attendanceRecords, CHUNK_SIZE);
    const prevDutyChunks = chunkArray(params.prevSnapshot.dutyRecords, CHUNK_SIZE);

    ops.push((b) =>
      b.set(doc(db, 'samd_csv_batches', safeBatchId), {
        id: safeBatchId,
        fileName: params.csvBatchMeta!.fileName.slice(0, 140),
        periodLabel: params.csvBatchMeta!.periodLabel.slice(0, 80),
        sheetStartDate: params.csvBatchMeta!.sheetStartDate.slice(0, 20),
        rowCount: Math.max(0, Math.min(50000, Math.round(params.csvBatchMeta!.rowCount))),
        uploadedBy: params.csvBatchMeta!.uploadedBy.slice(0, 120) || 'Portal Atasan',
        uploadedAt: params.csvBatchMeta!.uploadedAt.slice(0, 40),
        mode: params.csvBatchMeta!.mode === 'merge' ? 'merge' : 'replace',
        prevMemberChunkCount: prevMemChunks.length,
        prevAttendanceChunkCount: prevAttChunks.length,
        prevDutyChunkCount: prevDutyChunks.length,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      })
    );

    prevMemChunks.forEach((items, idx) => {
      ops.push((b) =>
        b.set(doc(db, 'samd_batch_snapshots', `${safeBatchId}_members_${idx}`), {
          batchId: safeBatchId,
          kind: 'members',
          chunkIndex: idx,
          items: stripUndefined(items).slice(0, 200),
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
        })
      );
    });
    prevAttChunks.forEach((items, idx) => {
      ops.push((b) =>
        b.set(doc(db, 'samd_batch_snapshots', `${safeBatchId}_attendance_${idx}`), {
          batchId: safeBatchId,
          kind: 'attendance',
          chunkIndex: idx,
          items: stripUndefined(items).slice(0, 200),
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
        })
      );
    });
    prevDutyChunks.forEach((items, idx) => {
      ops.push((b) =>
        b.set(doc(db, 'samd_batch_snapshots', `${safeBatchId}_duties_${idx}`), {
          batchId: safeBatchId,
          kind: 'duties',
          chunkIndex: idx,
          items: stripUndefined(items).slice(0, 200),
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
        })
      );
    });
  }

  if (params.activityLog) {
    const safeLogId = sanitizeId(params.activityLog.id, 'log');
    ops.push((b) =>
      b.set(doc(db, 'samd_activity_logs', safeLogId), {
        id: safeLogId,
        actor: (params.activityLog!.actor || 'Portal Atasan').slice(0, 120),
        action: (params.activityLog!.action || 'Sinkronisasi').slice(0, 100),
        detail: (params.activityLog!.detail || '-').slice(0, 500),
        timestamp: (params.activityLog!.timestamp || new Date().toISOString()).slice(0, 40),
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      })
    );
  }

  ops.push((b) =>
    b.set(doc(db, 'samd_public_meta', 'current'), {
      isPublic: true,
      syncVersion: nextVersion,
      memberChunkCount: memberChunks.length,
      attendanceChunkCount: attChunks.length,
      dutyChunkCount: dutyChunks.length,
      totalMembers: params.members.length,
      lastFileName: (params.lastFileName || '').slice(0, 140),
      lastPeriodLabel: (params.lastPeriodLabel || '').slice(0, 80),
      lastSummary: stripUndefined(params.lastSummary || {}),
      updatedBy: (params.updatedBy || 'Portal Atasan').slice(0, 120),
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    })
  );

  await commitOperationsInBatches(ops, 'samd_public_meta/current');
  return nextVersion;
}

export async function rollbackBatchInFirestore(
  batchId: string,
  actorName: string
): Promise<{
  members: DepartmentMember[];
  attendanceRecords: AttendanceRecord[];
  dutyRecords: DutyRecord[];
} | null> {
  const user = await ensureVerifiedCloudUser();
  if (!user) {
    throw new Error('Masuk dengan Google Cloud Sync terlebih dahulu untuk rollback lintas deployment.');
  }

  const safeBatchId = sanitizeId(batchId, 'batch');
  const batchPath = `samd_csv_batches/${safeBatchId}`;
  let batchSnap;
  try {
    batchSnap = await getDocFromServer(doc(db, 'samd_csv_batches', safeBatchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, batchPath);
  }

  if (!batchSnap.exists()) return null;
  const meta = batchSnap.data();
  const prevMemberChunkCount = Number(meta.prevMemberChunkCount) || 0;
  const prevAttendanceChunkCount = Number(meta.prevAttendanceChunkCount) || 0;
  const prevDutyChunkCount = Number(meta.prevDutyChunkCount) || 0;

  const readSnapshotChunks = async (
    kind: 'members' | 'attendance' | 'duties',
    count: number
  ): Promise<unknown[]> => {
    const reads = Array.from({ length: count }, async (_u, idx) => {
      const snapId = `${safeBatchId}_${kind}_${idx}`;
      try {
        const snap = await getDocFromServer(doc(db, 'samd_batch_snapshots', snapId));
        return snap.exists() && Array.isArray(snap.data().items) ? snap.data().items : [];
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `samd_batch_snapshots/${snapId}`);
      }
    });
    return (await Promise.all(reads)).flat();
  };

  const [prevMembers, prevAttendance, prevDuties] = await Promise.all([
    readSnapshotChunks('members', prevMemberChunkCount),
    readSnapshotChunks('attendance', prevAttendanceChunkCount),
    readSnapshotChunks('duties', prevDutyChunkCount),
  ]);

  const logId = sanitizeId(`log-rb-${Date.now()}`, 'log');
  await publishRosterToFirestore({
    members: prevMembers as DepartmentMember[],
    attendanceRecords: prevAttendance as AttendanceRecord[],
    dutyRecords: prevDuties as DutyRecord[],
    lastFileName: `Rollback: ${String(meta.fileName || '')}`.slice(0, 140),
    lastPeriodLabel: String(meta.periodLabel || 'Periode Sebelumnya').slice(0, 80),
    lastSummary: null,
    updatedBy: actorName,
    activityLog: {
      id: logId,
      timestamp: new Date().toISOString(),
      actor: actorName,
      action: 'Rollback Batch CSV Cloud',
      detail: `Membatalkan batch ${String(meta.fileName || safeBatchId)} di Cloud Sync.`,
    },
  });

  const deleteOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [
    (b) => b.delete(doc(db, 'samd_csv_batches', safeBatchId)),
  ];
  for (let i = 0; i < prevMemberChunkCount; i++) {
    deleteOps.push((b) => b.delete(doc(db, 'samd_batch_snapshots', `${safeBatchId}_members_${i}`)));
  }
  for (let i = 0; i < prevAttendanceChunkCount; i++) {
    deleteOps.push((b) => b.delete(doc(db, 'samd_batch_snapshots', `${safeBatchId}_attendance_${i}`)));
  }
  for (let i = 0; i < prevDutyChunkCount; i++) {
    deleteOps.push((b) => b.delete(doc(db, 'samd_batch_snapshots', `${safeBatchId}_duties_${i}`)));
  }
  await commitOperationsInBatches(deleteOps, batchPath);

  return {
    members: prevMembers as DepartmentMember[],
    attendanceRecords: prevAttendance as AttendanceRecord[],
    dutyRecords: prevDuties as DutyRecord[],
  };
}

export async function publishSiteConfigToFirestore(
  config: SiteConfigOverride,
  actorName: string
): Promise<void> {
  const user = await ensureVerifiedCloudUser();
  if (!user) return;
  const path = 'samd_site_config/current';
  try {
    await setDoc(doc(db, 'samd_site_config', 'current'), {
      isPublic: true,
      departmentName: (config.departmentName || '').slice(0, 80),
      heroTitle: (config.heroTitle || '').slice(0, 120),
      heroTagline: (config.heroTagline || '').slice(0, 240),
      heroMission: (config.heroMission || '').slice(0, 600),
      portalHeading: (config.portalHeading || '').slice(0, 100),
      announcementTitle: (config.announcementTitle || '').slice(0, 140),
      announcementBody: (config.announcementBody || '').slice(0, 800),
      alertStatus: config.alertStatus || 'NORMAL',
      updatedBy: (actorName || config.updatedBy || 'Portal Atasan').slice(0, 120),
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function publishPublicHubToFirestore(
  hub: PublicInfoHubData,
  actorName: string
): Promise<void> {
  const user = await ensureVerifiedCloudUser();
  if (!user) return;
  const path = 'samd_public_hub/current';
  try {
    await setDoc(doc(db, 'samd_public_hub', 'current'), {
      isPublic: true,
      news: stripUndefined((hub.news || []).slice(0, 40)),
      serviceFees: stripUndefined((hub.serviceFees || []).slice(0, 60)),
      emergencyContacts: stripUndefined((hub.emergencyContacts || []).slice(0, 40)),
      regulations: stripUndefined((hub.regulations || []).slice(0, 40)),
      recruitment: stripUndefined(hub.recruitment || {
        status: 'DIBUKA',
        batchLabel: '',
        deadlineLabel: '',
        generalRequirements: '',
        positions: [],
      }),
      updatedBy: (actorName || hub.updatedBy || 'Portal Atasan').slice(0, 120),
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteActivityLogInFirestore(logId: string): Promise<void> {
  const user = await ensureVerifiedCloudUser();
  if (!user) return;
  const safeId = sanitizeId(logId, 'log');
  try {
    await deleteDoc(doc(db, 'samd_activity_logs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `samd_activity_logs/${safeId}`);
  }
}

export async function clearActivityLogsInFirestore(isBootstrapped: boolean): Promise<void> {
  const user = await ensureVerifiedCloudUser();
  if (!user) return;
  try {
    const q = isBootstrapped
      ? query(collection(db, 'samd_activity_logs'), limit(100))
      : query(collection(db, 'samd_activity_logs'), where('ownerUid', '==', user.uid), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const ops = snap.docs.map((d) => (b: ReturnType<typeof writeBatch>) => b.delete(d.ref));
    await commitOperationsInBatches(ops, 'samd_activity_logs');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'samd_activity_logs');
  }
}

export async function ensureCloudInitialSeed(params: {
  members: DepartmentMember[];
  attendanceRecords: AttendanceRecord[];
  dutyRecords: DutyRecord[];
  siteConfig: SiteConfigOverride | null;
  publicHub: PublicInfoHubData | null;
  lastFileName: string;
  lastPeriodLabel: string;
  lastSummary: ParsedCsvImportResult['summary'] | null;
  actorName: string;
  latestBatch?: CsvBatchRecord;
}): Promise<boolean> {
  const user = await ensureVerifiedCloudUser();
  if (!user || params.members.length === 0) return false;
  let exists = false;
  try {
    const metaSnap = await getDocFromServer(doc(db, 'samd_public_meta', 'current'));
    exists = metaSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'samd_public_meta/current');
  }
  if (exists) return false;

  await publishRosterToFirestore({
    members: params.members,
    attendanceRecords: params.attendanceRecords,
    dutyRecords: params.dutyRecords,
    lastFileName: params.lastFileName,
    lastPeriodLabel: params.lastPeriodLabel,
    lastSummary: params.lastSummary,
    updatedBy: params.actorName,
    csvBatchMeta: params.latestBatch,
    prevSnapshot: params.latestBatch
      ? {
          members: params.members,
          attendanceRecords: params.attendanceRecords,
          dutyRecords: params.dutyRecords,
        }
      : undefined,
    activityLog: {
      id: sanitizeId(`log-seed-${Date.now()}`, 'log'),
      timestamp: new Date().toISOString(),
      actor: params.actorName,
      action: 'Inisialisasi Cloud Sync',
      detail: `Sinkronisasi awal ${params.members.length} anggota ke Firestore (AI Studio ↔ Vercel).`,
    },
  });

  if (params.siteConfig) {
    await publishSiteConfigToFirestore(params.siteConfig, params.actorName);
  }
  if (params.publicHub) {
    await publishPublicHubToFirestore(params.publicHub, params.actorName);
  }
  return true;
}
