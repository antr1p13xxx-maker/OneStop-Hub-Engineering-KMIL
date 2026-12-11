import React, { useState, useEffect } from 'react';
import { UserRole, CustomLogoConfig, WorkspacePresenceMember } from '../types';
import { ROLE_CONFIGS } from '../services/auth';
import { SHARED_WORKSPACE_ID } from '../services/storage';
import {
  Layers,
  Plus,
  Moon,
  Sun,
  FolderSearch,
  Settings2,
  Download,
  HelpCircle,
  Shield,
  ShieldCheck,
  Eye,
  Lock,
  Sliders,
  Zap,
  Camera,
  Cloud,
  CloudOff,
  CloudAlert,
  RefreshCw,
  Users,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { PWAInstallButton } from './PWAInstallButton';

export type CloudSyncStatus = 'local' | 'connecting' | 'syncing' | 'synced' | 'offline' | 'error';

interface HeaderProps {
  theme: 'light' | 'dark';
  currentRole: UserRole;
  onOpenRoleSwitch: () => void;
  canAddShortcut: boolean;
  canEditLogo?: boolean;
  customLogo?: CustomLogoConfig | null;
  onOpenLogoSettings?: () => void;
  onToggleTheme: () => void;
  onOpenAddModal: () => void;
  onOpenManageGroups: () => void;
  onOpenBackupModal: () => void;
  onOpenHelpModal: () => void;
  onOpenSettings: () => void;
  onPlayJarvisIntro: () => void;
  onSelectGroupFilter: (groupId: string) => void;
  activeFilterGroup: string;
  firebaseUser?: User | null;
  cloudSyncStatus?: CloudSyncStatus;
  activeWorkspaceId?: string;
  presenceMembers?: WorkspacePresenceMember[];
  isSigningInGoogle?: boolean;
  onSignInGoogle?: () => void;
  onOpenCloudSettings?: () => void;
  onAppInstalled?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  theme,
  currentRole,
  onOpenRoleSwitch,
  canAddShortcut,
  canEditLogo = true,
  customLogo,
  onOpenLogoSettings,
  onToggleTheme,
  onOpenAddModal,
  onOpenManageGroups,
  onOpenBackupModal,
  onOpenHelpModal,
  onOpenSettings,
  onPlayJarvisIntro,
  onSelectGroupFilter,
  activeFilterGroup,
  firebaseUser,
  cloudSyncStatus = 'local',
  activeWorkspaceId = SHARED_WORKSPACE_ID,
  presenceMembers = [],
  isSigningInGoogle = false,
  onSignInGoogle,
  onOpenCloudSettings,
  onAppInstalled,
}) => {
  const roleConfig = ROLE_CONFIGS[currentRole];
  const [logoImgError, setLogoImgError] = useState(false);

  useEffect(() => {
    setLogoImgError(false);
  }, [customLogo?.src]);

  const hasValidLogo = Boolean(customLogo?.src && !logoImgError);
  const isPersonalSpace = Boolean(firebaseUser && activeWorkspaceId === firebaseUser.uid);

  return (
    <header className="sticky top-0 z-30 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 clay-header transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 sm:gap-3 lg:gap-6 h-16">
          {/* Zone 1: Single text wordmark + customizable logo photo */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 xl:flex-initial">
            <div className="flex items-center gap-2.5 sm:gap-3 group/logo min-w-0">
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectGroupFilter('all')}
                  className="flex items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  title="OneStop Hub Engineering"
                >
                  {hasValidLogo ? (
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 overflow-hidden flex items-center justify-center shadow-xs clay-icon-well">
                      <img
                        src={customLogo!.src}
                        alt="OneStop Hub Engineering"
                        onError={() => setLogoImgError(true)}
                        className={`w-full h-full ${
                          customLogo!.fit === 'contain' ? 'object-contain p-0.5' : 'object-cover'
                        }`}
                      />
                    </div>
                  ) : (
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white flex items-center justify-center font-bold shadow-xs clay-btn-primary">
                      <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                  )}
                </button>

                {onOpenLogoSettings && (
                  <button
                    type="button"
                    onClick={onOpenLogoSettings}
                    title={
                      canEditLogo
                        ? 'Ganti Foto Logo OneStop Hub'
                        : 'Ganti Foto Logo OneStop Hub (Khusus Role Lead / Manager)'
                    }
                    aria-label="Ganti Foto Logo OneStop Hub"
                    className="absolute -bottom-1 -right-1 w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-500 flex items-center justify-center shadow-xs opacity-90 group-hover/logo:opacity-100 hover:scale-110 transition-all cursor-pointer"
                  >
                    <Camera className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectGroupFilter('all')}
                className="text-left min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
              >
                <span className="block text-sm sm:text-base lg:text-lg font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 dark:from-indigo-400 dark:via-violet-400 dark:to-pink-400 bg-clip-text text-transparent truncate whitespace-nowrap">
                  OneStop Hub Engineering
                </span>
              </button>
            </div>
          </div>

          {/* Zone 2: Clean single-line text navigation links (shown on xl+ to prevent tablet crowding) */}
          <nav className="hidden xl:flex items-center gap-4 text-sm font-medium text-neutral-600 dark:text-neutral-400 shrink-0">
            <button
              onClick={() => onSelectGroupFilter('all')}
              className={`hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0 ${
                activeFilterGroup === 'all'
                  ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                  : ''
              }`}
            >
              Semua Pintasan
            </button>
            <button
              onClick={() => onSelectGroupFilter('group-drive')}
              className={`flex items-center gap-1.5 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0 ${
                activeFilterGroup === 'group-drive'
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : ''
              }`}
            >
              <FolderSearch className="w-4 h-4 text-emerald-500" />
              Drive Lokal (D:)
            </button>
            <button
              onClick={onOpenManageGroups}
              className="flex items-center gap-1.5 hover:text-violet-600 dark:hover:text-violet-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-4 h-4 text-violet-500" />
              Kelola Grup
            </button>
            <button
              onClick={onOpenHelpModal}
              className="flex items-center gap-1.5 hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-4 h-4 text-amber-500" />
              Panduan
            </button>
            <button
              onClick={onOpenBackupModal}
              className="flex items-center gap-1.5 hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-sky-500" />
              Cadangan
            </button>
          </nav>

          {/* Zone 3: Role Switcher + Cloud Sync + Settings + Theme Toggle + Primary Action */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Role Switcher Pill Button */}
            <button
              type="button"
              onClick={onOpenRoleSwitch}
              title={
                currentRole === 'manager'
                  ? 'Peran: Manager Engineering. Klik untuk kelola akses email & role tim.'
                  : `Peran saat ini: ${roleConfig.name}. Klik untuk info akses akun.`
              }
              className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all hover:shadow-2xs whitespace-nowrap shrink-0 clay-btn-soft ${roleConfig.badgeColor}`}
            >
              {currentRole === 'viewer' ? (
                <Eye className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
              ) : currentRole === 'lead' ? (
                <Shield className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              )}
              <span className="hidden md:inline">{roleConfig.name}</span>
              <span className="hidden sm:inline md:hidden">
                {currentRole === 'viewer' ? 'Viewer' : currentRole === 'lead' ? 'Lead' : 'Manager'}
              </span>
            </button>

            {/* Live Collaborators Indicator (Multi-User Real-Time) */}
            {firebaseUser && !isPersonalSpace && presenceMembers.length > 0 && (
              <button
                type="button"
                onClick={onOpenCloudSettings || onOpenSettings}
                title={`${presenceMembers.length} pengguna sedang aktif di workspace ini. Klik untuk kelola room & kolaborator.`}
                className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/35 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors whitespace-nowrap shrink-0 clay-btn-soft"
              >
                <span className="flex -space-x-1.5 items-center">
                  {presenceMembers.slice(0, 3).map((member) =>
                    member.photoURL ? (
                      <img
                        key={member.uid}
                        src={member.photoURL}
                        alt={member.displayName}
                        className="w-4 h-4 rounded-full ring-1 ring-white dark:ring-neutral-900 object-cover"
                      />
                    ) : (
                      <span
                        key={member.uid}
                        className="w-4 h-4 rounded-full ring-1 ring-white dark:ring-neutral-900 bg-indigo-600 text-white text-[9px] font-bold flex items-center justify-center"
                      >
                        {member.displayName[0]?.toUpperCase() || 'U'}
                      </span>
                    )
                  )}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="w-3 h-3 hidden md:inline text-indigo-500 dark:text-indigo-400" />
                  <span>{presenceMembers.length}</span>
                  <span className="hidden lg:inline">Live</span>
                </span>
              </button>
            )}

            {/* Firebase Cloud / Google Account Button */}
            {firebaseUser ? (
              <button
                type="button"
                onClick={onOpenCloudSettings || onOpenSettings}
                title={
                  cloudSyncStatus === 'offline'
                    ? `Mode Cache Offline (${firebaseUser.email || 'Google'}) — Perubahan akan tersinkron otomatis saat online`
                    : cloudSyncStatus === 'error'
                    ? `Sinkronisasi Firebase perlu perhatian (${firebaseUser.email || 'Google'})`
                    : cloudSyncStatus === 'connecting' || cloudSyncStatus === 'syncing'
                    ? `Menyinkronkan data live dengan Firebase Cloud...`
                    : `Live Cloud Multi-User Aktif (${isPersonalSpace ? 'Workspace Pribadi' : activeWorkspaceId})`
                }
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 clay-btn-soft ${
                  cloudSyncStatus === 'error'
                    ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                    : cloudSyncStatus === 'offline'
                    ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                    : cloudSyncStatus === 'connecting' || cloudSyncStatus === 'syncing'
                    ? 'border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                }`}
              >
                {cloudSyncStatus === 'error' ? (
                  <CloudAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                ) : cloudSyncStatus === 'offline' ? (
                  <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : cloudSyncStatus === 'connecting' || cloudSyncStatus === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 animate-spin shrink-0" />
                ) : (
                  <span className="relative inline-flex items-center justify-center shrink-0">
                    <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  </span>
                )}
                <span className="hidden lg:inline max-w-[110px] truncate">
                  {cloudSyncStatus === 'offline'
                    ? 'Offline'
                    : cloudSyncStatus === 'error'
                    ? 'Sync Error'
                    : cloudSyncStatus === 'connecting'
                    ? 'Menghubungkan...'
                    : cloudSyncStatus === 'syncing'
                    ? 'Menyinkron...'
                    : isPersonalSpace
                    ? 'Cloud Pribadi'
                    : 'Live Tim'}
                </span>
              </button>
            ) : onSignInGoogle ? (
              <button
                type="button"
                onClick={onSignInGoogle}
                disabled={isSigningInGoogle}
                title="Masuk dengan Google untuk mengaktifkan Live Cloud Multi-User"
                className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 clay-btn-soft"
              >
                <Cloud className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="hidden lg:inline">
                  {isSigningInGoogle ? 'Menghubungkan...' : 'Live Cloud'}
                </span>
              </button>
            ) : null}

            {/* J.A.R.V.I.S. HUD Opening Trigger */}
            <button
              type="button"
              onClick={onPlayJarvisIntro}
              aria-label="Buka Animasi J.A.R.V.I.S. HUD"
              title="Putar Animasi J.A.R.V.I.S. Startup HUD"
              className="hidden md:inline-flex p-2 text-cyan-600 dark:text-cyan-400 hover:text-cyan-700 dark:hover:text-cyan-300 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 rounded-lg transition-colors border border-transparent hover:border-cyan-200 dark:hover:border-cyan-800/60 shrink-0"
            >
              <Zap className="w-4 h-4" />
            </button>

            {/* Settings Button (Mobile & quick access) */}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Buka Pengaturan Tampilan & Densitas"
              title="Pengaturan Tampilan & Densitas Kartu (Small/Medium/Large)"
              className="p-1.5 sm:p-2 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors shrink-0 clay-btn-soft"
            >
              <Sliders className="w-4 h-4" />
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Ganti mode tampilan"
              title={
                theme === 'dark'
                  ? 'Mode Gelap aktif (Transisi halus). Klik untuk beralih ke Mode Terang.'
                  : 'Mode Terang aktif (Transisi halus). Klik untuk beralih ke Mode Gelap.'
              }
              className="p-1.5 sm:p-2 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors shrink-0 clay-btn-soft"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
            </button>

            {/* PWA Install Button (hidden automatically if already installed in standalone mode) */}
            <PWAInstallButton variant="header" onInstalledToast={onAppInstalled} />

            {/* Add Shortcut button with permission handling */}
            {canAddShortcut ? (
              <button
                type="button"
                onClick={onOpenAddModal}
                aria-label="Tambah Pintasan Baru"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 clay-btn-primary"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Tambah Pintasan</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenRoleSwitch}
                title="Mode Viewer (Hanya Lihat). Klik untuk info akses & login Google."
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800/80 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg border border-neutral-200 dark:border-neutral-700 transition-colors whitespace-nowrap shrink-0 clay-btn-soft"
              >
                <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                <span className="hidden sm:inline">Mode Lihat</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
