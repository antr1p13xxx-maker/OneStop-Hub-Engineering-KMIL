import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  CardDensity,
  CustomLogoConfig,
  ShortcutGroup,
  ShortcutItem,
  SortOption,
  UiStyle,
  UserRole,
  ViewMode,
  WorkspaceAccessEntry,
  WorkspaceAccessMode,
  WorkspaceAccessStatus,
  WorkspaceMemberEntry,
  WorkspacePresenceMember,
  WorkspaceSummary,
} from '../types';
import { isPrimaryManagerEmail, normalizeEmail } from './auth';
import { SHARED_WORKSPACE_ID } from './storage';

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

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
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
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = logFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('Quota exceeded') ||
    msg.includes('resource-exhausted') ||
    msg.includes('Free daily read units per project')
  );
}

export interface SnapshotSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface RemoteChangeSummary {
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  actorName?: string;
  sampleTitle?: string;
}

export function isNotFoundError(error: unknown): boolean {
  const code = (error as { code?: string })?.code?.toLowerCase() || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
  return (
    code === 'not-found' ||
    msg.includes('no document to update') ||
    msg.includes('not-found')
  );
}

export type WorkspaceAccessDeniedReason =
  | 'WORKSPACE_PRIVATE'
  | 'WORKSPACE_ACCESS_REVOKED'
  | 'WORKSPACE_ACCESS_RESTRICTED';

export class WorkspaceAccessDeniedError extends Error {
  reason: WorkspaceAccessDeniedReason;

  constructor(reason: WorkspaceAccessDeniedReason, message: string) {
    super(message);
    this.name = 'WorkspaceAccessDeniedError';
    this.reason = reason;
  }
}

export function formatFirestoreErrorForUser(error: unknown): {
  message: string;
  isQuota: boolean;
  code?: string;
} {
  if (error instanceof WorkspaceAccessDeniedError) {
    return {
      message: error.message,
      isQuota: false,
      code: error.reason,
    };
  }

  if (isQuotaExceededError(error)) {
    return {
      message:
        'Kuota harian gratis Firestore telah terlampaui (Quota exceeded). Data lokal tetap tersimpan dan akan disinkronkan kembali setelah kuota direset.',
      isQuota: true,
    };
  }

  const rawCode = (error as { code?: string })?.code?.toLowerCase() || '';
  let rawMessage = error instanceof Error ? error.message : String(error || '');
  try {
    const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      rawMessage = parsed.error;
    }
  } catch {
    // Plain error message
  }

  const lower = rawMessage.toLowerCase();
  const hostHint =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'domain aplikasi ini';

  if (rawCode === 'auth/unauthorized-domain' || lower.includes('unauthorized-domain')) {
    return {
      message: `Domain "${hostHint}" belum diotorisasi di Firebase Authentication. Tambahkan "${hostHint}" di Firebase Console → Authentication → Settings → Authorized domains.`,
      isQuota: false,
      code: 'auth/unauthorized-domain',
    };
  }
  if (rawCode === 'auth/operation-not-allowed' || lower.includes('operation-not-allowed')) {
    return {
      message:
        'Metode login Google belum diaktifkan di Firebase Console → Authentication → Sign-in method.',
      isQuota: false,
      code: 'auth/operation-not-allowed',
    };
  }
  if (rawCode === 'auth/popup-blocked' || lower.includes('popup-blocked')) {
    return {
      message:
        'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini atau buka aplikasi di tab baru lalu coba lagi.',
      isQuota: false,
      code: 'auth/popup-blocked',
    };
  }
  if (rawCode === 'auth/network-request-failed' || lower.includes('network-request-failed')) {
    return {
      message:
        'Permintaan autentikasi Google gagal karena gangguan jaringan. Periksa koneksi internet Anda lalu coba lagi.',
      isQuota: false,
      code: 'auth/network-request-failed',
    };
  }
  if (
    rawCode === 'permission-denied' ||
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return {
      message:
        'Izin akses Firestore ditolak. Pastikan Anda masuk dengan akun Google yang memiliki email terverifikasi atau workspace tidak bersifat pribadi milik pengguna lain.',
      isQuota: false,
      code: 'permission-denied',
    };
  }
  if (
    rawCode === 'unavailable' ||
    lower.includes('unavailable') ||
    lower.includes('the client is offline') ||
    lower.includes('network') ||
    lower.includes('offline')
  ) {
    return {
      message:
        'Koneksi ke server Firebase Firestore sedang terganggu. Perubahan tersimpan di cache lokal dan akan tersinkron otomatis saat online.',
      isQuota: false,
      code: 'unavailable',
    };
  }
  if (rawCode === 'failed-precondition' || lower.includes('failed-precondition') || lower.includes('index')) {
    return {
      message:
        'Database Firestore belum siap atau membutuhkan indeks. Silakan coba muat ulang halaman.',
      isQuota: false,
      code: 'failed-precondition',
    };
  }

  return {
    message: rawMessage || 'Gagal menyinkronkan data dengan Firebase Firestore.',
    isQuota: false,
    code: rawCode || undefined,
  };
}

// ============================================================================
// Blueprint Validation & Sanitization Helpers (Matches firebase-blueprint.json)
// ============================================================================
const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const VALID_GROUP_COLORS = new Set<ShortcutGroup['color']>([
  'indigo',
  'blue',
  'emerald',
  'amber',
  'rose',
  'purple',
  'cyan',
  'slate',
]);
const VALID_SHORTCUT_TYPES = new Set<ShortcutItem['type']>([
  'web',
  'directory',
  'protocol',
  'file',
]);
const VALID_ICON_TYPES = new Set<ShortcutItem['iconType']>([
  'preset',
  'favicon',
  'custom',
  'drive',
]);

export function sanitizeId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  if (cleaned.length >= 1 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}-${Date.now()}`.slice(0, 128);
}

export function emailToAccessDocId(email: string): string {
  return normalizeEmail(email)
    .replace(/@/g, '_at_')
    .replace(/\./g, '_dot_')
    .replace(/[^a-zA-Z0-9_\-]/g, '_');
}

function parseAppRole(value: unknown, fallback: UserRole = 'viewer'): UserRole {
  if (value === 'manager' || value === 'lead' || value === 'viewer') {
    return value;
  }
  return fallback;
}

function clampString(value: string, maxLength: number, fallback = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

export function getActorDisplayName(user: User | null | undefined): string {
  if (!user) return 'Engineer';
  const rawName = (user.displayName || '').trim();
  if (rawName && !rawName.includes('@')) {
    return clampString(rawName, 80, 'Engineer');
  }
  if (user.email) {
    const emailPrefix = user.email.split('@')[0] || 'Engineer';
    return clampString(emailPrefix, 80, 'Engineer');
  }
  return 'Engineer';
}

function sanitizeTags(tags?: string[]): string[] | undefined {
  if (!Array.isArray(tags) || tags.length === 0) return undefined;
  const cleaned = tags
    .map((t) => String(t).trim().slice(0, 40))
    .filter((t) => t.length > 0)
    .slice(0, 10);
  return cleaned.length > 0 ? cleaned : undefined;
}

function toTimestampMillis(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export interface WorkspacePreferencesPayload {
  cardDensity: CardDensity;
  viewMode: ViewMode;
  theme: 'light' | 'dark';
  uiStyle: UiStyle;
  sortBy: SortOption;
  jarvisIntroEnabled: boolean;
  jarvisAudioEnabled: boolean;
  customLogo: CustomLogoConfig | null;
}

export interface UserPreferencesPayload {
  cardDensity: CardDensity;
  viewMode: ViewMode;
  theme: 'light' | 'dark';
  uiStyle: UiStyle;
  sortBy: SortOption;
  jarvisIntroEnabled: boolean;
  jarvisAudioEnabled: boolean;
  hudOverlayEnabled: boolean;
}

// ============================================================================
// Private Profile, Per-User UI Preferences & Shared Workspace Membership
// ============================================================================
export async function syncUserProfile(user: User): Promise<void> {
  const uid = sanitizeId(user.uid, 'user');
  const profilePath = `users/${uid}/private/profile`;

  const email = clampString(user.email || `${uid}@google.user`, 254, `${uid}@google.user`);
  const displayName = clampString(user.displayName || email.split('@')[0] || 'Engineer', 120, 'Engineer');
  const photoURL = user.photoURL ? clampString(user.photoURL, 500) : '';

  try {
    const profileRef = doc(db, 'users', uid, 'private', 'profile');
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        payload.photoURL = photoURL;
      }
      await setDoc(profileRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        updatePayload.photoURL = photoURL;
      } else {
        updatePayload.photoURL = deleteField();
      }
      await updateDoc(profileRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function ensureWorkspaceAndMembership(
  user: User,
  workspaceId: string
): Promise<{ workspace: WorkspaceSummary; isNewWorkspace: boolean; resolvedAppRole: UserRole }> {
  const uid = sanitizeId(user.uid, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const workspacePath = `workspaces/${wsId}`;
  const memberPath = `workspaces/${wsId}/members/${uid}`;

  const displayName = getActorDisplayName(user);
  const photoURL = user.photoURL ? clampString(user.photoURL, 500) : '';
  const isPersonal = wsId === uid;
  const isPrimaryAdmin = isPrimaryManagerEmail(user.email);
  const accessDocId = user.email ? emailToAccessDocId(user.email) : '';
  const hasValidAccessDocId =
    accessDocId.length >= 1 && accessDocId.length <= 128 && VALID_ID_REGEX.test(accessDocId);

  try {
    const workspaceRef = doc(db, 'workspaces', wsId);
    const memberRef = doc(db, 'workspaces', wsId, 'members', uid);
    const workspaceSnap = navigator.onLine
      ? await getDocFromServer(workspaceRef).catch(() => getDoc(workspaceRef))
      : await getDoc(workspaceRef);

    if (!workspaceSnap.exists()) {
      const wsName = isPersonal
        ? 'Workspace Pribadi'
        : wsId === SHARED_WORKSPACE_ID
        ? 'OneStop Hub Tim Bersama'
        : `Room Tim: ${wsId}`;
      const visibility: 'shared' | 'private' = isPersonal ? 'private' : 'shared';
      const accessMode: WorkspaceAccessMode = 'open';

      const batch = writeBatch(db);
      batch.set(workspaceRef, {
        id: wsId,
        ownerId: uid,
        name: clampString(wsName, 100, 'OneStop Hub Engineering'),
        visibility,
        accessMode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const memberPayload: Record<string, unknown> = {
        uid,
        displayName,
        role: 'owner',
        appRole: 'manager',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        memberPayload.photoURL = photoURL;
      }
      batch.set(memberRef, memberPayload);
      await batch.commit();

      return {
        workspace: { id: wsId, name: wsName, visibility, accessMode, ownerId: uid },
        isNewWorkspace: true,
        resolvedAppRole: 'manager',
      };
    }

    const wsData = workspaceSnap.data() as Record<string, unknown>;
    const visibility: 'shared' | 'private' = wsData.visibility === 'private' ? 'private' : 'shared';
    const accessMode: WorkspaceAccessMode =
      wsData.accessMode === 'restricted' ? 'restricted' : 'open';
    const ownerId = String(wsData.ownerId || uid);
    const wsName = String(wsData.name || 'OneStop Hub Engineering');
    const isOwner = ownerId === uid;

    if (visibility === 'private' && !isOwner && !isPrimaryAdmin) {
      throw new WorkspaceAccessDeniedError(
        'WORKSPACE_PRIVATE',
        'Workspace ini bersifat pribadi milik pengguna lain. Beralihlah ke Workspace Tim Bersama atau buat Room Tim baru.'
      );
    }

    // Resolve server-enforced accessList entry for caller's verified email
    let accessSnapData: Record<string, unknown> | null = null;
    const accessRef = hasValidAccessDocId
      ? doc(db, 'workspaces', wsId, 'accessList', accessDocId)
      : null;

    if (accessRef) {
      try {
        const accessSnap = navigator.onLine
          ? await getDocFromServer(accessRef).catch(() => getDoc(accessRef))
          : await getDoc(accessRef);
        if (accessSnap.exists()) {
          accessSnapData = accessSnap.data() as Record<string, unknown>;
        }
      } catch {
        accessSnapData = null;
      }
    }

    let resolvedAppRole: UserRole = 'viewer';

    if (isPrimaryAdmin || isOwner) {
      resolvedAppRole = 'manager';
    } else if (accessSnapData) {
      if (accessSnapData.status === 'revoked') {
        throw new WorkspaceAccessDeniedError(
          'WORKSPACE_ACCESS_REVOKED',
          `Akses akun Google (${user.email || 'Anda'}) di workspace "${wsName}" telah diblokir/dicabut oleh Manager Engineering.`
        );
      }
      resolvedAppRole = parseAppRole(accessSnapData.appRole, 'viewer');
    } else if (accessMode === 'restricted') {
      throw new WorkspaceAccessDeniedError(
        'WORKSPACE_ACCESS_RESTRICTED',
        `Workspace "${wsName}" menggunakan Mode Terbatas. Hanya email yang didaftarkan oleh Manager Engineering (${user.email || 'akun ini'} belum terdaftar) yang diizinkan masuk.`
      );
    } else {
      resolvedAppRole = 'viewer';
    }

    // Link caller UID back onto their active accessList record so Manager can sync/remove cleanly
    if (accessRef && accessSnapData && accessSnapData.status === 'active' && accessSnapData.linkedUid !== uid) {
      try {
        await updateDoc(accessRef, {
          linkedUid: uid,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking
      }
    }

    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists()) {
      const memberPayload: Record<string, unknown> = {
        uid,
        displayName,
        role: isOwner ? 'owner' : 'member',
        appRole: resolvedAppRole,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        memberPayload.photoURL = photoURL;
      }
      await setDoc(memberRef, memberPayload);
    } else {
      const updateMemberPayload: Record<string, unknown> = {
        displayName,
        appRole: resolvedAppRole,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        updateMemberPayload.photoURL = photoURL;
      } else {
        updateMemberPayload.photoURL = deleteField();
      }
      await updateDoc(memberRef, updateMemberPayload);
    }

    return {
      workspace: { id: wsId, name: wsName, visibility, accessMode, ownerId },
      isNewWorkspace: false,
      resolvedAppRole,
    };
  } catch (error) {
    if (error instanceof WorkspaceAccessDeniedError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, memberPath || workspacePath);
  }
}

export async function bootstrapUserPreferences(
  userId: string,
  localPrefs: UserPreferencesPayload
): Promise<UserPreferencesPayload> {
  const uid = sanitizeId(userId, 'user');
  const prefsPath = `users/${uid}/private/preferences`;
  const prefsRef = doc(db, 'users', uid, 'private', 'preferences');

  try {
    const snap = await getDoc(prefsRef);
    if (snap.exists()) {
      return parseUserPreferencesDoc(snap.data() as Record<string, unknown>);
    }

    // Check legacy workspace settings/{uid} for seamless upgrade if present
    let seed = localPrefs;
    try {
      const legacySettingsSnap = await getDoc(doc(db, 'workspaces', uid, 'settings', 'config'));
      if (legacySettingsSnap.exists()) {
        const legacy = parseSettingsDoc(legacySettingsSnap.data() as Record<string, unknown>);
        seed = {
          cardDensity: legacy.cardDensity,
          viewMode: legacy.viewMode,
          theme: legacy.theme,
          uiStyle: legacy.uiStyle,
          sortBy: legacy.sortBy,
          jarvisIntroEnabled: legacy.jarvisIntroEnabled,
          jarvisAudioEnabled: legacy.jarvisAudioEnabled,
          hudOverlayEnabled: localPrefs.hudOverlayEnabled,
        };
      }
    } catch {
      // Legacy doc might not exist; fallback to localPrefs
    }

    await setDoc(prefsRef, {
      ownerId: uid,
      cardDensity: seed.cardDensity,
      viewMode: seed.viewMode,
      theme: seed.theme,
      uiStyle: seed.uiStyle === 'classic' ? 'classic' : 'claymorphism',
      sortBy: seed.sortBy === 'recent' || seed.sortBy === 'name' ? seed.sortBy : 'clicks',
      jarvisIntroEnabled: Boolean(seed.jarvisIntroEnabled),
      jarvisAudioEnabled: Boolean(seed.jarvisAudioEnabled),
      hudOverlayEnabled: Boolean(seed.hudOverlayEnabled),
      updatedAt: serverTimestamp(),
    });

    return seed;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, prefsPath);
  }
}

function buildGroupCreateDoc(
  uid: string,
  group: ShortcutGroup,
  index: number,
  actorName?: string
) {
  const id = sanitizeId(group.id, `group-${index}`);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    name: clampString(group.name, 80, 'Grup Baru'),
    color: VALID_GROUP_COLORS.has(group.color) ? group.color : 'indigo',
    icon: clampString(group.icon, 250000, 'Folder'),
    order:
      typeof group.order === 'number' && Number.isFinite(group.order)
        ? Math.min(Math.max(0, group.order), 10000)
        : index + 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (group.description && group.description.trim()) {
    payload.description = clampString(group.description, 240);
  }
  if (actorName && actorName.trim()) {
    payload.updatedByName = clampString(actorName, 80);
  }
  return { id, payload };
}

function buildShortcutCreateDoc(
  uid: string,
  shortcut: ShortcutItem,
  validGroupIds: Set<string>,
  fallbackGroupId: string,
  actorName?: string
) {
  const id = sanitizeId(shortcut.id, 'sc');
  const rawGroupId = sanitizeId(shortcut.groupId, 'group');
  const groupId = validGroupIds.has(rawGroupId) ? rawGroupId : fallbackGroupId;

  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    title: clampString(shortcut.title, 120, 'Pintasan Tanpa Nama'),
    url: clampString(shortcut.url, 1000, 'https://example.com'),
    type: VALID_SHORTCUT_TYPES.has(shortcut.type) ? shortcut.type : 'web',
    groupId,
    iconType: VALID_ICON_TYPES.has(shortcut.iconType) ? shortcut.iconType : 'preset',
    isPinned: Boolean(shortcut.isPinned),
    clickCount:
      typeof shortcut.clickCount === 'number' && Number.isFinite(shortcut.clickCount)
        ? Math.min(Math.max(0, Math.floor(shortcut.clickCount)), 100000000)
        : 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (shortcut.description && shortcut.description.trim()) {
    payload.description = clampString(shortcut.description, 500);
  }
  if (shortcut.iconValue && shortcut.iconValue.trim()) {
    const trimmedIcon = shortcut.iconValue.trim();
    if (trimmedIcon.length > 250000) {
      throw new Error('Ukuran foto ikon pintasan terlalu besar (maksimal 250KB).');
    }
    payload.iconValue = clampString(trimmedIcon, 250000);
  }
  if (shortcut.color && shortcut.color.trim()) {
    payload.color = clampString(shortcut.color, 30);
  }
  if (typeof shortcut.lastOpened === 'number' && Number.isFinite(shortcut.lastOpened) && shortcut.lastOpened >= 0) {
    payload.lastOpened = Math.floor(shortcut.lastOpened);
  }
  const cleanTags = sanitizeTags(shortcut.tags);
  if (cleanTags) {
    payload.tags = cleanTags;
  }
  if (actorName && actorName.trim()) {
    payload.updatedByName = clampString(actorName, 80);
  }

  return { id, payload };
}

function buildSettingsCreateDoc(
  uid: string,
  prefs: WorkspacePreferencesPayload,
  actorName?: string
) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    cardDensity: prefs.cardDensity,
    viewMode: prefs.viewMode,
    theme: prefs.theme,
    uiStyle: prefs.uiStyle === 'classic' ? 'classic' : 'claymorphism',
    sortBy: prefs.sortBy === 'recent' || prefs.sortBy === 'name' ? prefs.sortBy : 'clicks',
    jarvisIntroEnabled: Boolean(prefs.jarvisIntroEnabled),
    jarvisAudioEnabled: Boolean(prefs.jarvisAudioEnabled),
    updatedAt: serverTimestamp(),
  };
  if (prefs.customLogo?.src && prefs.customLogo.src.trim().length > 0 && prefs.customLogo.src.length <= 250000) {
    payload.customLogoSrc = prefs.customLogo.src;
    payload.customLogoFit = prefs.customLogo.fit === 'contain' ? 'contain' : 'cover';
  }
  if (actorName && actorName.trim()) {
    payload.updatedByName = clampString(actorName, 80);
  }
  return payload;
}

export async function bootstrapInitialWorkspaceData(
  userId: string,
  workspaceId: string,
  localGroups: ShortcutGroup[],
  localShortcuts: ShortcutItem[],
  localPrefs: WorkspacePreferencesPayload,
  actorName?: string,
  canSeedWorkspace = true
): Promise<'migrated_legacy' | 'seeded_local' | 'joined_existing'> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const groupsPath = `workspaces/${wsId}/groups`;
  const settingsPath = `workspaces/${wsId}/settings/config`;

  let existingGroupsSnap;
  try {
    // Check server when online so joining users don't overwrite server data because of empty local cache
    const q = query(collection(db, 'workspaces', wsId, 'groups'), limit(1));
    existingGroupsSnap = navigator.onLine
      ? await getDocsFromServer(q).catch(() => getDocs(q))
      : await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, groupsPath);
  }

  let status: 'migrated_legacy' | 'seeded_local' | 'joined_existing' = 'joined_existing';

  if (existingGroupsSnap.empty && canSeedWorkspace) {
    let seedGroups = localGroups;
    let seedShortcuts = localShortcuts;
    let seedLogo = localPrefs.customLogo;

    // If bootstrapping the default shared hub for the very first time, migrate user's legacy personal workspace if present
    if (wsId === SHARED_WORKSPACE_ID && wsId !== uid) {
      try {
        const [legacyGroupsSnap, legacyShortcutsSnap, legacySettingsSnap] = await Promise.all([
          getDocs(query(collection(db, 'workspaces', uid, 'groups'), limit(100))),
          getDocs(query(collection(db, 'workspaces', uid, 'shortcuts'), limit(500))),
          getDoc(doc(db, 'workspaces', uid, 'settings', 'config')),
        ]);
        if (!legacyGroupsSnap.empty) {
          seedGroups = legacyGroupsSnap.docs
            .map((d) => parseGroupDoc(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => a.order - b.order);
          seedShortcuts = legacyShortcutsSnap.docs.map((d) =>
            parseShortcutDoc(d.id, d.data() as Record<string, unknown>)
          );
          if (legacySettingsSnap.exists()) {
            const legacySettings = parseSettingsDoc(legacySettingsSnap.data() as Record<string, unknown>);
            if (legacySettings.customLogo) {
              seedLogo = legacySettings.customLogo;
            }
          }
          status = 'migrated_legacy';
        }
      } catch {
        // No legacy workspace or inaccessible; continue with localGroups
      }
    }

    if (seedGroups.length > 0) {
      if (status !== 'migrated_legacy') {
        status = 'seeded_local';
      }

      const groupBatch = writeBatch(db);
      const validGroupIds = new Set<string>();

      seedGroups.forEach((group, idx) => {
        const { id, payload } = buildGroupCreateDoc(uid, group, idx, actorName);
        validGroupIds.add(id);
        groupBatch.set(doc(db, 'workspaces', wsId, 'groups', id), payload);
      });

      try {
        await groupBatch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, groupsPath);
      }

      if (seedShortcuts.length > 0) {
        const fallbackGroupId = Array.from(validGroupIds)[0];
        const chunkSize = 400;
        for (let i = 0; i < seedShortcuts.length; i += chunkSize) {
          const chunk = seedShortcuts.slice(i, i + chunkSize);
          const shortcutBatch = writeBatch(db);
          chunk.forEach((sc) => {
            const { id, payload } = buildShortcutCreateDoc(
              uid,
              sc,
              validGroupIds,
              fallbackGroupId,
              actorName
            );
            shortcutBatch.set(doc(db, 'workspaces', wsId, 'shortcuts', id), payload);
          });
          try {
            await shortcutBatch.commit();
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}/shortcuts`);
          }
        }
      }
    }

    try {
      const settingsRef = doc(db, 'workspaces', wsId, 'settings', 'config');
      const settingsSnap = await getDoc(settingsRef);
      if (!settingsSnap.exists()) {
        await setDoc(settingsRef, buildSettingsCreateDoc(uid, { ...localPrefs, customLogo: seedLogo }, actorName));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, settingsPath);
    }
  } else {
    try {
      const settingsRef = doc(db, 'workspaces', wsId, 'settings', 'config');
      const settingsSnap = await getDoc(settingsRef);
      if (!settingsSnap.exists()) {
        await setDoc(settingsRef, buildSettingsCreateDoc(uid, localPrefs, actorName));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, settingsPath);
    }
  }

  return status;
}

// ============================================================================
// Document Parsers
// ============================================================================
function parseGroupDoc(id: string, data: Record<string, unknown>): ShortcutGroup {
  return {
    id: String(data.id || id),
    name: String(data.name || ''),
    description: typeof data.description === 'string' ? data.description : undefined,
    color: VALID_GROUP_COLORS.has(data.color as ShortcutGroup['color'])
      ? (data.color as ShortcutGroup['color'])
      : 'indigo',
    icon: String(data.icon || 'Folder'),
    order: typeof data.order === 'number' ? data.order : 0,
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
  };
}

function parseShortcutDoc(id: string, data: Record<string, unknown>): ShortcutItem {
  return {
    id: String(data.id || id),
    title: String(data.title || ''),
    url: String(data.url || ''),
    type: VALID_SHORTCUT_TYPES.has(data.type as ShortcutItem['type'])
      ? (data.type as ShortcutItem['type'])
      : 'web',
    groupId: String(data.groupId || ''),
    description: typeof data.description === 'string' ? data.description : undefined,
    iconType: VALID_ICON_TYPES.has(data.iconType as ShortcutItem['iconType'])
      ? (data.iconType as ShortcutItem['iconType'])
      : 'preset',
    iconValue: typeof data.iconValue === 'string' ? data.iconValue : undefined,
    color: typeof data.color === 'string' ? data.color : undefined,
    isPinned: Boolean(data.isPinned),
    clickCount: typeof data.clickCount === 'number' ? data.clickCount : 0,
    lastOpened: typeof data.lastOpened === 'number' ? data.lastOpened : undefined,
    tags: Array.isArray(data.tags) ? data.tags.map((t) => String(t)) : undefined,
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
    createdAt: toTimestampMillis(data.createdAt),
  };
}

function parseSettingsDoc(data: Record<string, unknown>): WorkspacePreferencesPayload {
  const customLogoSrc = typeof data.customLogoSrc === 'string' ? data.customLogoSrc : '';
  const customLogo: CustomLogoConfig | null = customLogoSrc
    ? {
        src: customLogoSrc,
        fit: data.customLogoFit === 'contain' ? 'contain' : 'cover',
      }
    : null;

  return {
    cardDensity:
      data.cardDensity === 'small' || data.cardDensity === 'large' ? data.cardDensity : 'medium',
    viewMode:
      data.viewMode === 'list' || data.viewMode === 'sections' || data.viewMode === 'orbit'
        ? data.viewMode
        : 'grid',
    theme: data.theme === 'dark' ? 'dark' : 'light',
    uiStyle: data.uiStyle === 'classic' ? 'classic' : 'claymorphism',
    sortBy: data.sortBy === 'recent' || data.sortBy === 'name' ? data.sortBy : 'clicks',
    jarvisIntroEnabled: data.jarvisIntroEnabled !== false,
    jarvisAudioEnabled: data.jarvisAudioEnabled !== false,
    customLogo,
  };
}

function parseUserPreferencesDoc(data: Record<string, unknown>): UserPreferencesPayload {
  return {
    cardDensity:
      data.cardDensity === 'small' || data.cardDensity === 'large' ? data.cardDensity : 'medium',
    viewMode:
      data.viewMode === 'list' || data.viewMode === 'sections' || data.viewMode === 'orbit'
        ? data.viewMode
        : 'grid',
    theme: data.theme === 'dark' ? 'dark' : 'light',
    uiStyle: data.uiStyle === 'classic' ? 'classic' : 'claymorphism',
    sortBy: data.sortBy === 'recent' || data.sortBy === 'name' ? data.sortBy : 'clicks',
    jarvisIntroEnabled: data.jarvisIntroEnabled !== false,
    jarvisAudioEnabled: data.jarvisAudioEnabled !== false,
    hudOverlayEnabled: data.hudOverlayEnabled !== false,
  };
}

function parsePresenceDoc(id: string, data: Record<string, unknown>): WorkspacePresenceMember {
  const role: UserRole =
    data.appRole === 'manager' || data.appRole === 'lead' ? data.appRole : 'viewer';
  return {
    uid: String(data.uid || id),
    displayName: clampString(String(data.displayName || 'Engineer'), 80, 'Engineer'),
    photoURL: typeof data.photoURL === 'string' && data.photoURL.trim() ? data.photoURL : undefined,
    appRole: role,
    status: data.status === 'away' ? 'away' : 'online',
    updatedAt: toTimestampMillis(data.updatedAt),
  };
}

function parseAccessEntryDoc(id: string, data: Record<string, unknown>): WorkspaceAccessEntry {
  return {
    id,
    email: normalizeEmail(String(data.email || '')),
    displayName:
      typeof data.displayName === 'string' && data.displayName.trim()
        ? clampString(data.displayName, 80)
        : undefined,
    appRole: parseAppRole(data.appRole, 'viewer'),
    status: data.status === 'revoked' ? 'revoked' : 'active',
    linkedUid:
      typeof data.linkedUid === 'string' && data.linkedUid.trim() ? data.linkedUid : undefined,
    addedByUid: String(data.addedByUid || ''),
    addedByEmail:
      typeof data.addedByEmail === 'string' && data.addedByEmail.trim()
        ? data.addedByEmail
        : undefined,
    updatedByName:
      typeof data.updatedByName === 'string' && data.updatedByName.trim()
        ? data.updatedByName
        : undefined,
    createdAt: toTimestampMillis(data.createdAt),
    updatedAt: toTimestampMillis(data.updatedAt),
  };
}

function parseMemberDoc(id: string, data: Record<string, unknown>): WorkspaceMemberEntry {
  const role: WorkspaceMemberEntry['role'] =
    data.role === 'owner' || data.role === 'editor' ? data.role : 'member';
  return {
    uid: String(data.uid || id),
    displayName: clampString(String(data.displayName || 'Engineer'), 80, 'Engineer'),
    photoURL: typeof data.photoURL === 'string' && data.photoURL.trim() ? data.photoURL : undefined,
    role,
    appRole: parseAppRole(data.appRole, 'viewer'),
    joinedAt: toTimestampMillis(data.joinedAt),
    updatedAt: toTimestampMillis(data.updatedAt),
  };
}

// ============================================================================
// Real-Time Subscriptions (Collaborative Multi-User + Live Presence)
// ============================================================================
export function subscribeToGroups(
  workspaceId: string,
  onData: (
    groups: ShortcutGroup[],
    meta: SnapshotSyncMeta,
    remoteChange?: RemoteChangeSummary
  ) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/groups`;
  const q = query(collection(db, 'workspaces', wsId, 'groups'), limit(100));
  let isInitialSnapshot = true;

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const parsed: ShortcutGroup[] = snapshot.docs.map((d) =>
        parseGroupDoc(d.id, d.data() as Record<string, unknown>)
      );
      parsed.sort((a, b) => a.order - b.order);

      let remoteChange: RemoteChangeSummary | undefined;
      if (!isInitialSnapshot && !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
        const changes = snapshot.docChanges();
        if (changes.length > 0) {
          let addedCount = 0;
          let modifiedCount = 0;
          let removedCount = 0;
          let actorName: string | undefined;
          let sampleTitle: string | undefined;
          changes.forEach((c) => {
            if (c.type === 'added') addedCount++;
            else if (c.type === 'modified') modifiedCount++;
            else if (c.type === 'removed') removedCount++;
            const raw = c.doc.data() as Record<string, unknown>;
            if (!actorName && typeof raw.updatedByName === 'string') actorName = raw.updatedByName;
            if (!sampleTitle && typeof raw.name === 'string') sampleTitle = raw.name;
          });
          remoteChange = { addedCount, modifiedCount, removedCount, actorName, sampleTitle };
        }
      }
      isInitialSnapshot = false;

      onData(
        parsed,
        {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        },
        remoteChange
      );
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.LIST, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToShortcuts(
  workspaceId: string,
  onData: (
    shortcuts: ShortcutItem[],
    meta: SnapshotSyncMeta,
    remoteChange?: RemoteChangeSummary
  ) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/shortcuts`;
  const q = query(collection(db, 'workspaces', wsId, 'shortcuts'), limit(500));
  let isInitialSnapshot = true;

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const parsed: ShortcutItem[] = snapshot.docs.map((d) =>
        parseShortcutDoc(d.id, d.data() as Record<string, unknown>)
      );

      let remoteChange: RemoteChangeSummary | undefined;
      if (!isInitialSnapshot && !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
        const changes = snapshot.docChanges();
        if (changes.length > 0) {
          let addedCount = 0;
          let modifiedCount = 0;
          let removedCount = 0;
          let actorName: string | undefined;
          let sampleTitle: string | undefined;
          changes.forEach((c) => {
            if (c.type === 'added') addedCount++;
            else if (c.type === 'modified') modifiedCount++;
            else if (c.type === 'removed') removedCount++;
            const raw = c.doc.data() as Record<string, unknown>;
            if (!actorName && typeof raw.updatedByName === 'string') actorName = raw.updatedByName;
            if (!sampleTitle && typeof raw.title === 'string') sampleTitle = raw.title;
          });
          remoteChange = { addedCount, modifiedCount, removedCount, actorName, sampleTitle };
        }
      }
      isInitialSnapshot = false;

      onData(
        parsed,
        {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        },
        remoteChange
      );
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.LIST, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToSettings(
  workspaceId: string,
  onData: (settings: WorkspacePreferencesPayload, meta: SnapshotSyncMeta) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/settings/config`;
  const ref = doc(db, 'workspaces', wsId, 'settings', 'config');

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) return;
      onData(parseSettingsDoc(snapshot.data() as Record<string, unknown>), {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.GET, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToUserPreferences(
  userId: string,
  onData: (prefs: UserPreferencesPayload, meta: SnapshotSyncMeta) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const uid = sanitizeId(userId, 'user');
  const path = `users/${uid}/private/preferences`;
  const ref = doc(db, 'users', uid, 'private', 'preferences');

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) return;
      onData(parseUserPreferencesDoc(snapshot.data() as Record<string, unknown>), {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.GET, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToWorkspacePresence(
  workspaceId: string,
  onData: (members: WorkspacePresenceMember[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/presence`;
  const q = query(collection(db, 'workspaces', wsId, 'presence'), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const activeCutoffMs = 3 * 60 * 1000; // 3 minutes live presence window
      const members = snapshot.docs
        .map((d) => parsePresenceDoc(d.id, d.data() as Record<string, unknown>))
        .filter((m) => now - m.updatedAt <= activeCutoffMs)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        });
      onData(members);
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.LIST, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export async function upsertWorkspacePresence(
  user: User,
  workspaceId: string,
  appRole: UserRole,
  status: 'online' | 'away' = 'online'
): Promise<void> {
  const uid = sanitizeId(user.uid, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/presence/${uid}`;
  const ref = doc(db, 'workspaces', wsId, 'presence', uid);

  const displayName = getActorDisplayName(user);
  const photoURL = user.photoURL ? clampString(user.photoURL, 500) : '';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        appRole,
        status,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        payload.photoURL = photoURL;
      }
      await setDoc(ref, payload);
    } else {
      const payload: Record<string, unknown> = {
        displayName,
        appRole,
        status,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        payload.photoURL = photoURL;
      } else {
        payload.photoURL = deleteField();
      }
      await updateDoc(ref, payload);
    }
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeWorkspacePresence(
  userId: string,
  workspaceId: string
): Promise<void> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/presence/${uid}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'presence', uid));
  } catch (error) {
    if (!isNotFoundError(error)) {
      logFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

// ============================================================================
// Email-Based Access & Role Management (Manager Controls + Live Enforcement)
// ============================================================================
export function subscribeToWorkspaceMeta(
  workspaceId: string,
  onUpdate: (summary: WorkspaceSummary) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}`;
  const ref = doc(db, 'workspaces', wsId);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data() as Record<string, unknown>;
      onUpdate({
        id: String(data.id || wsId),
        name: String(data.name || 'OneStop Hub Engineering'),
        visibility: data.visibility === 'private' ? 'private' : 'shared',
        accessMode: data.accessMode === 'restricted' ? 'restricted' : 'open',
        ownerId: String(data.ownerId || ''),
      });
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.GET, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToMyWorkspaceAccess(
  workspaceId: string,
  userEmail: string,
  onUpdate: (entry: WorkspaceAccessEntry | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const accessDocId = emailToAccessDocId(userEmail);
  if (!accessDocId || accessDocId.length > 128 || !VALID_ID_REGEX.test(accessDocId)) {
    onUpdate(null);
    return () => {};
  }
  const path = `workspaces/${wsId}/accessList/${accessDocId}`;
  const ref = doc(db, 'workspaces', wsId, 'accessList', accessDocId);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(parseAccessEntryDoc(snapshot.id, snapshot.data() as Record<string, unknown>));
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.GET, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToWorkspaceAccessList(
  workspaceId: string,
  onUpdate: (entries: WorkspaceAccessEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/accessList`;
  const q = query(collection(db, 'workspaces', wsId, 'accessList'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const entries = snapshot.docs
        .map((d) => parseAccessEntryDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onUpdate(entries);
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.LIST, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export function subscribeToWorkspaceMembers(
  workspaceId: string,
  onUpdate: (members: WorkspaceMemberEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/members`;
  const q = query(collection(db, 'workspaces', wsId, 'members'), limit(200));

  const roleWeight: Record<UserRole, number> = { manager: 0, lead: 1, viewer: 2 };

  return onSnapshot(
    q,
    (snapshot) => {
      const members = snapshot.docs
        .map((d) => parseMemberDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          if (a.role === 'owner' && b.role !== 'owner') return -1;
          if (a.role !== 'owner' && b.role === 'owner') return 1;
          if (roleWeight[a.appRole] !== roleWeight[b.appRole]) {
            return roleWeight[a.appRole] - roleWeight[b.appRole];
          }
          return a.displayName.localeCompare(b.displayName);
        });
      onUpdate(members);
    },
    (error) => {
      const info = logFirestoreError(error, OperationType.LIST, path);
      onError?.(new Error(JSON.stringify(info)));
    }
  );
}

export async function upsertWorkspaceAccessEntry(
  actorUser: User,
  workspaceId: string,
  params: {
    email: string;
    displayName?: string;
    appRole: UserRole;
    status: WorkspaceAccessStatus;
    linkedUid?: string;
  }
): Promise<WorkspaceAccessEntry> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const normalizedEmail = normalizeEmail(params.email);

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Masukkan alamat email Google yang valid (contoh: nama@gmail.com).');
  }
  if (normalizedEmail.length > 254) {
    throw new Error('Alamat email terlalu panjang (maksimal 254 karakter).');
  }

  const accessDocId = emailToAccessDocId(normalizedEmail);
  if (!accessDocId || accessDocId.length > 128 || !VALID_ID_REGEX.test(accessDocId)) {
    throw new Error('Format email mengandung karakter yang tidak didukung untuk ID akses.');
  }

  if (isPrimaryManagerEmail(normalizedEmail) && !isPrimaryManagerEmail(actorUser.email)) {
    throw new Error('Akun Manager Utama dilindungi dan tidak dapat diubah oleh Manager lain.');
  }

  const path = `workspaces/${wsId}/accessList/${accessDocId}`;
  const accessRef = doc(db, 'workspaces', wsId, 'accessList', accessDocId);
  const actorUid = sanitizeId(actorUser.uid, 'user');
  const actorName = getActorDisplayName(actorUser);
  const actorEmail = normalizeEmail(actorUser.email);
  const cleanDisplayName = params.displayName?.trim()
    ? clampString(params.displayName, 80)
    : undefined;
  const safeRole = parseAppRole(params.appRole, 'viewer');
  const safeStatus: WorkspaceAccessStatus = params.status === 'revoked' ? 'revoked' : 'active';

  try {
    const existingSnap = await getDoc(accessRef);
    let knownLinkedUid = params.linkedUid;

    if (!existingSnap.exists()) {
      const createPayload: Record<string, unknown> = {
        email: normalizedEmail,
        appRole: safeRole,
        status: safeStatus,
        addedByUid: actorUid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanDisplayName) {
        createPayload.displayName = cleanDisplayName;
      }
      if (actorEmail && actorEmail.length >= 3) {
        createPayload.addedByEmail = clampString(actorEmail, 254);
      }
      if (knownLinkedUid && VALID_ID_REGEX.test(knownLinkedUid)) {
        createPayload.linkedUid = sanitizeId(knownLinkedUid, 'user');
      }
      await setDoc(accessRef, createPayload);
    } else {
      const prev = existingSnap.data() as Record<string, unknown>;
      if (!knownLinkedUid && typeof prev.linkedUid === 'string') {
        knownLinkedUid = prev.linkedUid;
      }
      const updatePayload: Record<string, unknown> = {
        appRole: safeRole,
        status: safeStatus,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      };
      if (cleanDisplayName) {
        updatePayload.displayName = cleanDisplayName;
      } else if ('displayName' in prev) {
        updatePayload.displayName = deleteField();
      }
      await updateDoc(accessRef, updatePayload);
    }

    // Propagate immediate role / revocation change to active member & presence if linkedUid is known
    if (knownLinkedUid && VALID_ID_REGEX.test(knownLinkedUid) && knownLinkedUid !== actorUid) {
      const targetUid = sanitizeId(knownLinkedUid, 'user');
      const memberRef = doc(db, 'workspaces', wsId, 'members', targetUid);
      const presenceRef = doc(db, 'workspaces', wsId, 'presence', targetUid);
      try {
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists() && memberSnap.data()?.role !== 'owner') {
          if (safeStatus === 'revoked') {
            const batch = writeBatch(db);
            batch.delete(memberRef);
            batch.delete(presenceRef);
            await batch.commit();
          } else {
            await updateDoc(memberRef, {
              appRole: safeRole,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Non-blocking sync to members/presence
      }
    }

    return {
      id: accessDocId,
      email: normalizedEmail,
      displayName: cleanDisplayName,
      appRole: safeRole,
      status: safeStatus,
      linkedUid: knownLinkedUid,
      addedByUid: actorUid,
      addedByEmail: actorEmail || undefined,
      updatedByName: actorName,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeWorkspaceAccessEntry(
  workspaceId: string,
  entry: WorkspaceAccessEntry,
  actorEmail?: string | null
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  if (isPrimaryManagerEmail(entry.email) && !isPrimaryManagerEmail(actorEmail)) {
    throw new Error('Akun Manager Utama tidak dapat dihapus dari daftar.');
  }

  const path = `workspaces/${wsId}/accessList/${entry.id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'accessList', entry.id));
    if (entry.linkedUid && VALID_ID_REGEX.test(entry.linkedUid)) {
      const memberRef = doc(db, 'workspaces', wsId, 'members', entry.linkedUid);
      const memberSnap = await getDoc(memberRef).catch(() => null);
      if (memberSnap?.exists() && memberSnap.data()?.role !== 'owner') {
        const batch = writeBatch(db);
        batch.delete(memberRef);
        batch.delete(doc(db, 'workspaces', wsId, 'presence', entry.linkedUid));
        await batch.commit().catch(() => {});
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberUid: string,
  nextRole: UserRole
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const uid = sanitizeId(memberUid, 'user');
  const path = `workspaces/${wsId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'members', uid), {
      appRole: parseAppRole(nextRole, 'viewer'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeWorkspaceMember(
  workspaceId: string,
  memberUid: string
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const uid = sanitizeId(memberUid, 'user');
  const path = `workspaces/${wsId}/members/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'workspaces', wsId, 'members', uid));
    batch.delete(doc(db, 'workspaces', wsId, 'presence', uid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateWorkspaceAccessMode(
  workspaceId: string,
  accessMode: WorkspaceAccessMode
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId), {
      accessMode: accessMode === 'restricted' ? 'restricted' : 'open',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function refreshWorkspaceFromServer(
  userId: string,
  workspaceId: string
): Promise<{
  groups: ShortcutGroup[];
  shortcuts: ShortcutItem[];
  settings: WorkspacePreferencesPayload | null;
  userPrefs: UserPreferencesPayload | null;
}> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const groupsQuery = query(collection(db, 'workspaces', wsId, 'groups'), limit(100));
  const shortcutsQuery = query(collection(db, 'workspaces', wsId, 'shortcuts'), limit(500));
  const settingsRef = doc(db, 'workspaces', wsId, 'settings', 'config');
  const userPrefsRef = doc(db, 'users', uid, 'private', 'preferences');

  try {
    const [groupsSnap, shortcutsSnap, settingsSnap, userPrefsSnap] = await Promise.all([
      getDocsFromServer(groupsQuery),
      getDocsFromServer(shortcutsQuery),
      getDocFromServer(settingsRef),
      getDocFromServer(userPrefsRef).catch(() => null),
    ]);

    const groups = groupsSnap.docs
      .map((d) => parseGroupDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.order - b.order);

    const shortcuts = shortcutsSnap.docs.map((d) =>
      parseShortcutDoc(d.id, d.data() as Record<string, unknown>)
    );

    const settings = settingsSnap.exists()
      ? parseSettingsDoc(settingsSnap.data() as Record<string, unknown>)
      : null;

    const userPrefs =
      userPrefsSnap && userPrefsSnap.exists()
        ? parseUserPreferencesDoc(userPrefsSnap.data() as Record<string, unknown>)
        : null;

    return { groups, shortcuts, settings, userPrefs };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${wsId}`);
  }
}

// ============================================================================
// CRUD Operations (Workspace Shortcuts, Groups, Branding, Private Prefs)
// ============================================================================
export async function createShortcutInFirestore(
  userId: string,
  workspaceId: string,
  shortcut: ShortcutItem,
  actorName?: string
): Promise<void> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const scId = sanitizeId(shortcut.id, 'sc');
  const path = `workspaces/${wsId}/shortcuts/${scId}`;
  const validGroupId = sanitizeId(shortcut.groupId, 'group');
  const { payload } = buildShortcutCreateDoc(
    uid,
    { ...shortcut, id: scId },
    new Set([validGroupId]),
    validGroupId,
    actorName
  );

  try {
    await setDoc(doc(db, 'workspaces', wsId, 'shortcuts', scId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateShortcutInFirestore(
  userId: string,
  workspaceId: string,
  shortcut: ShortcutItem,
  actorName?: string
): Promise<void> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const scId = sanitizeId(shortcut.id, 'sc');
  const path = `workspaces/${wsId}/shortcuts/${scId}`;

  const trimmedIconValue = shortcut.iconValue?.trim();
  if (trimmedIconValue && trimmedIconValue.length > 250000) {
    throw new Error('Ukuran foto ikon pintasan terlalu besar (maksimal 250KB).');
  }

  const updatePayload: Record<string, unknown> = {
    title: clampString(shortcut.title, 120, 'Pintasan Tanpa Nama'),
    url: clampString(shortcut.url, 1000, 'https://example.com'),
    type: VALID_SHORTCUT_TYPES.has(shortcut.type) ? shortcut.type : 'web',
    groupId: sanitizeId(shortcut.groupId, 'group'),
    iconType: VALID_ICON_TYPES.has(shortcut.iconType) ? shortcut.iconType : 'preset',
    isPinned: Boolean(shortcut.isPinned),
    description: shortcut.description?.trim() ? clampString(shortcut.description, 500) : deleteField(),
    iconValue: trimmedIconValue ? clampString(trimmedIconValue, 250000) : deleteField(),
    color: shortcut.color?.trim() ? clampString(shortcut.color, 30) : deleteField(),
    tags: sanitizeTags(shortcut.tags) ?? deleteField(),
    updatedByName: actorName ? clampString(actorName, 80) : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'shortcuts', scId), updatePayload);
  } catch (error) {
    if (isNotFoundError(error)) {
      await createShortcutInFirestore(uid, wsId, { ...shortcut, id: scId }, actorName);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordShortcutLaunchInFirestore(
  workspaceId: string,
  shortcutId: string,
  lastOpened: number
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const scId = sanitizeId(shortcutId, 'sc');
  const path = `workspaces/${wsId}/shortcuts/${scId}`;
  try {
    await updateDoc(doc(db, 'workspaces', wsId, 'shortcuts', scId), {
      clickCount: increment(1),
      lastOpened: Math.floor(lastOpened),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isNotFoundError(error)) {
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleShortcutPinInFirestore(
  workspaceId: string,
  shortcutId: string,
  isPinned: boolean,
  actorName?: string
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const scId = sanitizeId(shortcutId, 'sc');
  const path = `workspaces/${wsId}/shortcuts/${scId}`;
  try {
    const payload: Record<string, unknown> = {
      isPinned: Boolean(isPinned),
      updatedAt: serverTimestamp(),
    };
    if (actorName && actorName.trim()) {
      payload.updatedByName = clampString(actorName, 80);
    }
    await updateDoc(doc(db, 'workspaces', wsId, 'shortcuts', scId), payload);
  } catch (error) {
    if (isNotFoundError(error)) {
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShortcutFromFirestore(
  workspaceId: string,
  shortcutId: string
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const scId = sanitizeId(shortcutId, 'sc');
  const path = `workspaces/${wsId}/shortcuts/${scId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'shortcuts', scId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function buildGroupUpdateDoc(
  group: ShortcutGroup,
  index: number,
  actorName?: string
): Record<string, unknown> {
  if (group.icon && group.icon.length > 250000) {
    throw new Error('Ukuran foto ikon grup terlalu besar (maksimal 250KB).');
  }
  return {
    name: clampString(group.name, 80, 'Grup Baru'),
    description: group.description?.trim() ? clampString(group.description, 240) : deleteField(),
    color: VALID_GROUP_COLORS.has(group.color) ? group.color : 'indigo',
    icon: clampString(group.icon, 250000, 'Folder'),
    order:
      typeof group.order === 'number' && Number.isFinite(group.order)
        ? Math.min(Math.max(0, group.order), 10000)
        : index + 1,
    updatedByName: actorName ? clampString(actorName, 80) : deleteField(),
    updatedAt: serverTimestamp(),
  };
}

export async function syncGroupsToFirestore(
  userId: string,
  workspaceId: string,
  _prevGroups: ShortcutGroup[],
  nextGroups: ShortcutGroup[],
  actorName?: string
): Promise<void> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const groupsCol = collection(db, 'workspaces', wsId, 'groups');
  const groupsPath = `workspaces/${wsId}/groups`;

  const prepared = nextGroups.map((group, index) => {
    const gId = sanitizeId(group.id, `group-${index}`);
    const createDoc = buildGroupCreateDoc(uid, { ...group, id: gId }, index, actorName);
    const updatePayload = buildGroupUpdateDoc(group, index, actorName);
    return { gId, createPayload: createDoc.payload, updatePayload };
  });

  const existingSnap = await getDocs(query(groupsCol, limit(100)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const nextIds = new Set(prepared.map((p) => p.gId));

  const ops: {
    type: 'set' | 'update' | 'delete';
    ref: ReturnType<typeof doc>;
    payload?: Record<string, unknown>;
  }[] = [];

  for (const item of prepared) {
    const ref = doc(db, 'workspaces', wsId, 'groups', item.gId);
    if (existingIds.has(item.gId)) {
      ops.push({ type: 'update', ref, payload: item.updatePayload });
    } else {
      ops.push({ type: 'set', ref, payload: item.createPayload });
    }
  }

  for (const oldDoc of existingSnap.docs) {
    if (!nextIds.has(oldDoc.id)) {
      ops.push({ type: 'delete', ref: oldDoc.ref });
    }
  }

  if (ops.length === 0) return;

  try {
    for (let i = 0; i < ops.length; i += 400) {
      const chunkBatch = writeBatch(db);
      ops.slice(i, i + 400).forEach((op) => {
        if (op.type === 'set' && op.payload) chunkBatch.set(op.ref, op.payload);
        else if (op.type === 'update' && op.payload) chunkBatch.update(op.ref, op.payload);
        else if (op.type === 'delete') chunkBatch.delete(op.ref);
      });
      await chunkBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, groupsPath);
  }
}

export async function deleteGroupInFirestore(
  workspaceId: string,
  groupId: string,
  mode: 'reassign' | 'purge',
  shortcutIds: string[],
  targetGroupId?: string,
  actorName?: string
): Promise<void> {
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const gId = sanitizeId(groupId, 'group');

  if (shortcutIds.length > 0) {
    if (mode === 'reassign' && targetGroupId) {
      const safeTargetGroupId = sanitizeId(targetGroupId, 'group');
      for (let i = 0; i < shortcutIds.length; i += 400) {
        const batch = writeBatch(db);
        shortcutIds.slice(i, i + 400).forEach((rawId) => {
          const scId = sanitizeId(rawId, 'sc');
          const updateData: Record<string, unknown> = {
            groupId: safeTargetGroupId,
            updatedAt: serverTimestamp(),
          };
          if (actorName && actorName.trim()) {
            updateData.updatedByName = clampString(actorName, 80);
          }
          batch.update(doc(db, 'workspaces', wsId, 'shortcuts', scId), updateData);
        });
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `workspaces/${wsId}/shortcuts`);
        }
      }
    } else if (mode === 'purge') {
      for (let i = 0; i < shortcutIds.length; i += 400) {
        const batch = writeBatch(db);
        shortcutIds.slice(i, i + 400).forEach((rawId) => {
          const scId = sanitizeId(rawId, 'sc');
          batch.delete(doc(db, 'workspaces', wsId, 'shortcuts', scId));
        });
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `workspaces/${wsId}/shortcuts`);
        }
      }
    }
  }

  const groupPath = `workspaces/${wsId}/groups/${gId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', wsId, 'groups', gId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, groupPath);
  }
}

export async function reassignShortcutsGroupInFirestore(
  workspaceId: string,
  shortcutIds: string[],
  toGroupId: string,
  actorName?: string
): Promise<void> {
  if (shortcutIds.length === 0) return;
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const targetGroupId = sanitizeId(toGroupId, 'group');
  const path = `workspaces/${wsId}/shortcuts`;

  try {
    for (let i = 0; i < shortcutIds.length; i += 400) {
      const batch = writeBatch(db);
      shortcutIds.slice(i, i + 400).forEach((rawId) => {
        const scId = sanitizeId(rawId, 'sc');
        const updateData: Record<string, unknown> = {
          groupId: targetGroupId,
          updatedAt: serverTimestamp(),
        };
        if (actorName && actorName.trim()) {
          updateData.updatedByName = clampString(actorName, 80);
        }
        batch.update(doc(db, 'workspaces', wsId, 'shortcuts', scId), updateData);
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveUserPreferencesToFirestore(
  userId: string,
  prefs: UserPreferencesPayload
): Promise<void> {
  const uid = sanitizeId(userId, 'user');
  const path = `users/${uid}/private/preferences`;
  const ref = doc(db, 'users', uid, 'private', 'preferences');

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        cardDensity: prefs.cardDensity,
        viewMode: prefs.viewMode,
        theme: prefs.theme,
        uiStyle: prefs.uiStyle === 'classic' ? 'classic' : 'claymorphism',
        sortBy: prefs.sortBy === 'recent' || prefs.sortBy === 'name' ? prefs.sortBy : 'clicks',
        jarvisIntroEnabled: Boolean(prefs.jarvisIntroEnabled),
        jarvisAudioEnabled: Boolean(prefs.jarvisAudioEnabled),
        hudOverlayEnabled: Boolean(prefs.hudOverlayEnabled),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        cardDensity: prefs.cardDensity,
        viewMode: prefs.viewMode,
        theme: prefs.theme,
        uiStyle: prefs.uiStyle === 'classic' ? 'classic' : 'claymorphism',
        sortBy: prefs.sortBy === 'recent' || prefs.sortBy === 'name' ? prefs.sortBy : 'clicks',
        jarvisIntroEnabled: Boolean(prefs.jarvisIntroEnabled),
        jarvisAudioEnabled: Boolean(prefs.jarvisAudioEnabled),
        hudOverlayEnabled: Boolean(prefs.hudOverlayEnabled),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCustomLogoToFirestore(
  userId: string,
  workspaceId: string,
  customLogo: CustomLogoConfig | null,
  fallbackPrefs: WorkspacePreferencesPayload,
  actorName?: string
): Promise<void> {
  if (customLogo?.src && customLogo.src.length > 250000) {
    throw new Error('Ukuran data logo terlalu besar untuk Firestore (maksimal 250KB).');
  }
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const path = `workspaces/${wsId}/settings/config`;
  const ref = doc(db, 'workspaces', wsId, 'settings', 'config');

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, buildSettingsCreateDoc(uid, { ...fallbackPrefs, customLogo }, actorName));
    } else if (customLogo && customLogo.src.trim().length > 0) {
      const updateData: Record<string, unknown> = {
        customLogoSrc: customLogo.src,
        customLogoFit: customLogo.fit === 'contain' ? 'contain' : 'cover',
        updatedAt: serverTimestamp(),
      };
      if (actorName && actorName.trim()) {
        updateData.updatedByName = clampString(actorName, 80);
      }
      await updateDoc(ref, updateData);
    } else {
      const updateData: Record<string, unknown> = {
        customLogoSrc: deleteField(),
        customLogoFit: deleteField(),
        updatedAt: serverTimestamp(),
      };
      if (actorName && actorName.trim()) {
        updateData.updatedByName = clampString(actorName, 80);
      }
      await updateDoc(ref, updateData);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function replaceWorkspaceDataInFirestore(
  userId: string,
  workspaceId: string,
  newGroups: ShortcutGroup[],
  newShortcuts: ShortcutItem[],
  actorName?: string
): Promise<void> {
  const uid = sanitizeId(userId, 'user');
  const wsId = sanitizeId(workspaceId || SHARED_WORKSPACE_ID, SHARED_WORKSPACE_ID);
  const shortcutsCol = collection(db, 'workspaces', wsId, 'shortcuts');
  const groupsCol = collection(db, 'workspaces', wsId, 'groups');

  // 1. Pre-build & validate ALL payloads in memory BEFORE writing anything
  const preparedGroups = newGroups.map((group, idx) => {
    const { id, payload: createPayload } = buildGroupCreateDoc(uid, group, idx, actorName);
    const updatePayload = buildGroupUpdateDoc(group, idx, actorName);
    return { id, createPayload, updatePayload };
  });

  const validGroupIds = new Set(preparedGroups.map((g) => g.id));
  const fallbackGroupId = preparedGroups[0]?.id || 'group-general';

  const preparedShortcuts =
    validGroupIds.size > 0
      ? newShortcuts.map((sc) => {
          const { id, payload: createPayload } = buildShortcutCreateDoc(
            uid,
            sc,
            validGroupIds,
            fallbackGroupId,
            actorName
          );
          const trimmedIconValue = sc.iconValue?.trim();
          const updatePayload: Record<string, unknown> = {
            title: createPayload.title,
            url: createPayload.url,
            type: createPayload.type,
            groupId: createPayload.groupId,
            iconType: createPayload.iconType,
            isPinned: createPayload.isPinned,
            description: sc.description?.trim() ? clampString(sc.description, 500) : deleteField(),
            iconValue: trimmedIconValue ? clampString(trimmedIconValue, 250000) : deleteField(),
            color: sc.color?.trim() ? clampString(sc.color, 30) : deleteField(),
            tags: sanitizeTags(sc.tags) ?? deleteField(),
            updatedByName: actorName ? clampString(actorName, 80) : deleteField(),
            updatedAt: serverTimestamp(),
          };
          return { id, createPayload, updatePayload };
        })
      : [];

  // 2. Fetch existing documents (unfiltered by ownerId so collaborative workspace stays in sync)
  const [existingGrpSnap, existingScSnap] = await Promise.all([
    getDocs(query(groupsCol, limit(100))),
    getDocs(query(shortcutsCol, limit(500))),
  ]);

  const existingGroupIds = new Set(existingGrpSnap.docs.map((d) => d.id));
  const existingShortcutIds = new Set(existingScSnap.docs.map((d) => d.id));
  const nextShortcutIds = new Set(preparedShortcuts.map((s) => s.id));

  // 3. Upsert groups FIRST (required so groupExistsInWorkspace rules succeed for shortcuts)
  if (preparedGroups.length > 0) {
    try {
      for (let i = 0; i < preparedGroups.length; i += 400) {
        const batch = writeBatch(db);
        preparedGroups.slice(i, i + 400).forEach((item) => {
          const ref = doc(db, 'workspaces', wsId, 'groups', item.id);
          if (existingGroupIds.has(item.id)) {
            batch.update(ref, item.updatePayload);
          } else {
            batch.set(ref, item.createPayload);
          }
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}/groups`);
    }
  }

  // 4. Upsert shortcuts
  if (preparedShortcuts.length > 0) {
    try {
      for (let i = 0; i < preparedShortcuts.length; i += 400) {
        const batch = writeBatch(db);
        preparedShortcuts.slice(i, i + 400).forEach((item) => {
          const ref = doc(db, 'workspaces', wsId, 'shortcuts', item.id);
          if (existingShortcutIds.has(item.id)) {
            batch.update(ref, item.updatePayload);
          } else {
            batch.set(ref, item.createPayload);
          }
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}/shortcuts`);
    }
  }

  // 5. Delete stale shortcuts
  const staleShortcutDocs = existingScSnap.docs.filter((d) => !nextShortcutIds.has(d.id));
  if (staleShortcutDocs.length > 0) {
    try {
      for (let i = 0; i < staleShortcutDocs.length; i += 400) {
        const batch = writeBatch(db);
        staleShortcutDocs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `workspaces/${wsId}/shortcuts`);
    }
  }

  // 6. Delete stale groups LAST
  const staleGroupDocs = existingGrpSnap.docs.filter((d) => !validGroupIds.has(d.id));
  if (staleGroupDocs.length > 0) {
    try {
      for (let i = 0; i < staleGroupDocs.length; i += 400) {
        const batch = writeBatch(db);
        staleGroupDocs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `workspaces/${wsId}/groups`);
    }
  }
}
