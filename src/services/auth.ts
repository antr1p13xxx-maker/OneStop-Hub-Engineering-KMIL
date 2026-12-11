import { UserRole, RolePermissions, RoleConfig } from '../types';

export const PRIMARY_MANAGER_EMAIL = 'an.tr1p13xxx@gmail.com';
export const PRIMARY_MANAGER_DISPLAY_EMAIL = 'An.Tr1p13xxx@gmail.com';

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function isPrimaryManagerEmail(email?: string | null): boolean {
  return normalizeEmail(email) === PRIMARY_MANAGER_EMAIL;
}

export const ROLE_CONFIGS: Record<UserRole, RoleConfig> = {
  viewer: {
    role: 'viewer',
    name: 'Viewer',
    description: 'Hanya bisa melihat, mencari, dan membuka pintasan serta direktori folder.',
    badgeColor:
      'text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700',
  },
  lead: {
    role: 'lead',
    name: 'Lead Engineering',
    description: 'Dapat menambah dan mengedit pintasan/grup, tetapi tidak diizinkan menghapus.',
    badgeColor:
      'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800',
  },
  manager: {
    role: 'manager',
    name: 'Manager Engineering',
    description:
      'Akses penuh untuk mengelola pintasan, grup, anggota tim, dan izin masuk berdasarkan akun email.',
    badgeColor:
      'text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800',
  },
};

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  viewer: {
    canAddShortcut: false,
    canEditShortcut: false,
    canDeleteShortcut: false,
    canManageGroups: false,
    canDeleteGroup: false,
    canImportBackup: false,
    canResetData: false,
  },
  lead: {
    canAddShortcut: true,
    canEditShortcut: true,
    canDeleteShortcut: false,
    canManageGroups: true,
    canDeleteGroup: false,
    canImportBackup: true,
    canResetData: false,
  },
  manager: {
    canAddShortcut: true,
    canEditShortcut: true,
    canDeleteShortcut: true,
    canManageGroups: true,
    canDeleteGroup: true,
    canImportBackup: true,
    canResetData: true,
  },
};

const LEGACY_SESSION_ROLE_KEY = 'onestop_hub_session_role_v1';
const LEGACY_STORAGE_ROLE_KEY = 'onestop_hub_current_role_v1';

export function clearLegacyStoredRole(): void {
  try {
    if (localStorage.getItem(LEGACY_STORAGE_ROLE_KEY)) {
      localStorage.removeItem(LEGACY_STORAGE_ROLE_KEY);
    }
    if (sessionStorage.getItem(LEGACY_SESSION_ROLE_KEY)) {
      sessionStorage.removeItem(LEGACY_SESSION_ROLE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}
