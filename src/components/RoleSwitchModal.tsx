import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  X,
  Shield,
  ShieldCheck,
  Eye,
  Check,
  AlertCircle,
  UserPlus,
  Users,
  Mail,
  Trash2,
  Ban,
  CheckCircle2,
  Globe,
  Lock,
  LogIn,
  LogOut,
  Crown,
} from 'lucide-react';
import {
  UserRole,
  WorkspaceAccessEntry,
  WorkspaceAccessMode,
  WorkspaceAccessStatus,
  WorkspaceMemberEntry,
  WorkspaceSummary,
} from '../types';
import {
  isPrimaryManagerEmail,
  normalizeEmail,
  PRIMARY_MANAGER_DISPLAY_EMAIL,
  ROLE_CONFIGS,
} from '../services/auth';

interface RoleSwitchModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRole: UserRole;
  firebaseUser?: User | null;
  isSigningInGoogle?: boolean;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  activeWorkspaceSummary?: WorkspaceSummary | null;
  accessListEntries?: WorkspaceAccessEntry[];
  workspaceMembers?: WorkspaceMemberEntry[];
  onUpsertAccessEntry?: (params: {
    email: string;
    displayName?: string;
    appRole: UserRole;
    status: WorkspaceAccessStatus;
    linkedUid?: string;
  }) => Promise<void>;
  onRemoveAccessEntry?: (entry: WorkspaceAccessEntry) => Promise<void>;
  onUpdateAccessMode?: (mode: WorkspaceAccessMode) => Promise<void>;
  onUpdateMemberRole?: (memberUid: string, nextRole: UserRole) => Promise<void>;
  onRemoveMember?: (memberUid: string) => Promise<void>;
}

export const RoleSwitchModal: React.FC<RoleSwitchModalProps> = ({
  isOpen,
  onClose,
  currentRole,
  firebaseUser = null,
  isSigningInGoogle = false,
  onSignInGoogle,
  onSignOutGoogle,
  activeWorkspaceSummary = null,
  accessListEntries = [],
  workspaceMembers = [],
  onUpsertAccessEntry,
  onRemoveAccessEntry,
  onUpdateAccessMode,
  onUpdateMemberRole,
  onRemoveMember,
}) => {
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<UserRole>('lead');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [isUpdatingMode, setIsUpdatingMode] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setEmailInput('');
      setNameInput('');
      setRoleInput('lead');
      setError('');
      setSuccessMsg('');
      setBusyEntryId(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isPrimaryAdmin = isPrimaryManagerEmail(firebaseUser?.email);
  const isManager = Boolean(firebaseUser && (currentRole === 'manager' || isPrimaryAdmin));
  const currentAccessMode: WorkspaceAccessMode =
    activeWorkspaceSummary?.accessMode === 'restricted' ? 'restricted' : 'open';
  const roleConfig = ROLE_CONFIGS[currentRole];

  const handleAddAccessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpsertAccessEntry) return;
    setError('');
    setSuccessMsg('');

    const normalized = normalizeEmail(emailInput);
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError('Masukkan alamat email Google yang valid (contoh: rekan.tim@gmail.com).');
      return;
    }

    setIsSubmitting(true);
    try {
      await onUpsertAccessEntry({
        email: normalized,
        displayName: nameInput.trim() || undefined,
        appRole: roleInput,
        status: 'active',
      });
      setSuccessMsg(
        `Akses ${ROLE_CONFIGS[roleInput].name} untuk ${normalized} berhasil disimpan.`
      );
      setEmailInput('');
      setNameInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan izin akses email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleAccessMode = async (mode: WorkspaceAccessMode) => {
    if (!onUpdateAccessMode || currentAccessMode === mode) return;
    setError('');
    setSuccessMsg('');
    setIsUpdatingMode(true);
    try {
      await onUpdateAccessMode(mode);
      setSuccessMsg(
        mode === 'restricted'
          ? 'Mode Terbatas aktif: hanya email terdaftar yang dapat masuk ke workspace ini.'
          : 'Mode Terbuka aktif: semua akun Google dapat masuk sebagai Viewer.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah mode akses workspace.');
    } finally {
      setIsUpdatingMode(false);
    }
  };

  const handleChangeEntryRole = async (entry: WorkspaceAccessEntry, nextRole: UserRole) => {
    if (!onUpsertAccessEntry || entry.appRole === nextRole) return;
    setError('');
    setSuccessMsg('');
    setBusyEntryId(entry.id);
    try {
      await onUpsertAccessEntry({
        email: entry.email,
        displayName: entry.displayName,
        appRole: nextRole,
        status: entry.status,
        linkedUid: entry.linkedUid,
      });
      setSuccessMsg(`Role ${entry.email} diubah menjadi ${ROLE_CONFIGS[nextRole].name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui role email.');
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleToggleEntryStatus = async (entry: WorkspaceAccessEntry) => {
    if (!onUpsertAccessEntry) return;
    const nextStatus: WorkspaceAccessStatus = entry.status === 'revoked' ? 'active' : 'revoked';
    setError('');
    setSuccessMsg('');
    setBusyEntryId(entry.id);
    try {
      await onUpsertAccessEntry({
        email: entry.email,
        displayName: entry.displayName,
        appRole: entry.appRole,
        status: nextStatus,
        linkedUid: entry.linkedUid,
      });
      setSuccessMsg(
        nextStatus === 'revoked'
          ? `Akses masuk ${entry.email} telah diblokir.`
          : `Akses masuk ${entry.email} diaktifkan kembali.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status akses email.');
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleDeleteEntry = async (entry: WorkspaceAccessEntry) => {
    if (!onRemoveAccessEntry) return;
    setError('');
    setSuccessMsg('');
    setBusyEntryId(entry.id);
    try {
      await onRemoveAccessEntry(entry);
      setSuccessMsg(`Email ${entry.email} dihapus dari daftar akses.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus email dari daftar akses.');
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleChangeMemberRole = async (member: WorkspaceMemberEntry, nextRole: UserRole) => {
    if (!onUpdateMemberRole || member.appRole === nextRole) return;
    setError('');
    setSuccessMsg('');
    setBusyEntryId(member.uid);
    try {
      await onUpdateMemberRole(member.uid, nextRole);
      setSuccessMsg(`Role ${member.displayName} diperbarui menjadi ${ROLE_CONFIGS[nextRole].name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui role anggota.');
    } finally {
      setBusyEntryId(null);
    }
  };

  const handleKickMember = async (member: WorkspaceMemberEntry) => {
    if (!onRemoveMember) return;
    setError('');
    setSuccessMsg('');
    setBusyEntryId(member.uid);
    try {
      await onRemoveMember(member.uid);
      setSuccessMsg(`${member.displayName} dikeluarkan dari anggota aktif workspace.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengeluarkan anggota.');
    } finally {
      setBusyEntryId(null);
    }
  };

  const otherMembers = workspaceMembers.filter(
    (m) => m.uid !== firebaseUser?.uid && m.role !== 'owner'
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl clay-modal relative my-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 truncate">
                {isManager ? 'Kelola Akses & Role Tim (Email)' : 'Hak Akses & Status Akun'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                {isManager
                  ? 'Tambahkan akun email yang boleh masuk dan atur role akses tanpa kata sandi'
                  : 'Role akses ditentukan otomatis dari akun Google oleh Manager Engineering'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 text-xs overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Active Account & Role Card */}
          <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-850/60 space-y-3 clay-subcard">
            {firebaseUser ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {firebaseUser.photoURL ? (
                    <img
                      src={firebaseUser.photoURL}
                      alt={firebaseUser.displayName || 'Google User'}
                      className="w-10 h-10 rounded-full border border-indigo-300 dark:border-indigo-700 shrink-0 object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                      {(firebaseUser.displayName || firebaseUser.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100 truncate">
                        {firebaseUser.displayName || 'Pengguna Google'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${roleConfig.badgeColor}`}
                      >
                        {currentRole === 'manager' ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : currentRole === 'lead' ? (
                          <Shield className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        <span>{roleConfig.name}</span>
                      </span>
                      {isPrimaryAdmin && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 text-[10px] font-bold">
                          <Crown className="w-3 h-3" />
                          <span>Manager Utama</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5 font-mono">
                      {firebaseUser.email}
                    </p>
                  </div>
                </div>

                {onSignOutGoogle && (
                  <button
                    type="button"
                    onClick={onSignOutGoogle}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Keluar Akun</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-neutral-500" />
                    <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
                      Mode Tamu — Viewer (Hanya Lihat)
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    Masuk dengan akun Google Anda. Akun Manager ({PRIMARY_MANAGER_DISPLAY_EMAIL}) atau
                    email yang diberi izin oleh Manager otomatis mendapatkan hak akses sesuai rolenya.
                  </p>
                </div>
                {onSignInGoogle && (
                  <button
                    type="button"
                    disabled={isSigningInGoogle}
                    onClick={onSignInGoogle}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold shadow-xs transition-colors shrink-0 cursor-pointer clay-btn-primary"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{isSigningInGoogle ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
                  </button>
                )}
              </div>
            )}

            <p className="text-[11px] text-neutral-600 dark:text-neutral-300 pt-2 border-t border-neutral-200/70 dark:border-neutral-800 leading-relaxed">
              <strong>Izin Saat Ini:</strong> {roleConfig.description}
            </p>
          </div>

          {/* Manager Access Management Panel */}
          {isManager ? (
            <>
              {/* 1. Workspace Admission Mode */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                    1. Kontrol Siapa yang Boleh Masuk
                  </h3>
                  <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                    {activeWorkspaceSummary?.name || 'Workspace Aktif'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isUpdatingMode}
                    onClick={() => void handleToggleAccessMode('open')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                      currentAccessMode === 'open'
                        ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 ring-1 ring-emerald-500'
                        : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Terbuka (Default Viewer)</span>
                      </span>
                      {currentAccessMode === 'open' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 leading-snug">
                      Siapa saja dengan akun Google dapat masuk sebagai <strong>Viewer</strong>, kecuali yang diblokir.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={isUpdatingMode}
                    onClick={() => void handleToggleAccessMode('restricted')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                      currentAccessMode === 'restricted'
                        ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/35 ring-1 ring-indigo-600 dark:ring-indigo-400'
                        : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Terbatas (Khusus Terdaftar)</span>
                      </span>
                      {currentAccessMode === 'restricted' && (
                        <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 leading-snug">
                      <strong>Hanya email aktif</strong> di daftar bawah ini yang boleh membuka workspace.
                    </p>
                  </button>
                </div>
              </div>

              {/* 2. Add / Update Email Form */}
              <form
                onSubmit={(e) => void handleAddAccessSubmit(e)}
                className="p-4 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                    2. Tambah atau Perbarui Akses Email Pengguna
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5 relative">
                    <Mail className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="Email Google (cth: tim@gmail.com)"
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      maxLength={80}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Nama/Label (opsional)"
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value={roleInput}
                      onChange={(e) => setRoleInput(e.target.value as UserRole)}
                      className="w-full px-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                    >
                      <option value="viewer">Viewer (Hanya Lihat)</option>
                      <option value="lead">Lead Engineering (Tambah/Edit)</option>
                      <option value="manager">Manager Engineering (Penuh)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Perubahan role berlaku real-time saat pengguna login dengan email tersebut.
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting || !emailInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold shadow-xs transition-colors cursor-pointer clay-btn-primary"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Akses Email'}</span>
                  </button>
                </div>
              </form>

              {/* 3. Email Access List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-indigo-500" />
                    <span>3. Daftar Email Terdaftar ({accessListEntries.length})</span>
                  </h3>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Manager Utama: {PRIMARY_MANAGER_DISPLAY_EMAIL}
                  </span>
                </div>

                {accessListEntries.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-center text-neutral-500 dark:text-neutral-400">
                    Belum ada email tambahan di daftar akses. Tambahkan email rekan tim melalui form di atas.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200/70 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden bg-white dark:bg-neutral-900">
                    {accessListEntries.map((entry) => {
                      const isEntryPrimary = isPrimaryManagerEmail(entry.email);
                      const isLockedForSecondary = isEntryPrimary && !isPrimaryAdmin;
                      const isBusy = busyEntryId === entry.id;
                      const isRevoked = entry.status === 'revoked';

                      return (
                        <div
                          key={entry.id}
                          className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isRevoked ? 'bg-rose-50/40 dark:bg-rose-950/15' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                                {entry.displayName || entry.email.split('@')[0]}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  isRevoked
                                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {isRevoked ? 'Diblokir' : 'Aktif'}
                              </span>
                              {entry.linkedUid ? (
                                <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                                  · Terhubung
                                </span>
                              ) : (
                                <span className="text-[10px] text-neutral-400">
                                  · Menunggu login
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                              {entry.email}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <select
                              disabled={isBusy || isLockedForSecondary}
                              value={entry.appRole}
                              onChange={(e) =>
                                void handleChangeEntryRole(entry, e.target.value as UserRole)
                              }
                              aria-label={`Ubah role untuk ${entry.email}`}
                              className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                            >
                              <option value="viewer">Viewer</option>
                              <option value="lead">Lead</option>
                              <option value="manager">Manager</option>
                            </select>

                            {!isEntryPrimary && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleToggleEntryStatus(entry)}
                                  title={isRevoked ? 'Aktifkan kembali akses' : 'Blokir akses email ini'}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                    isRevoked
                                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                                      : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
                                  }`}
                                >
                                  {isRevoked ? (
                                    <>
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Aktifkan</span>
                                    </>
                                  ) : (
                                    <>
                                      <Ban className="w-3 h-3" />
                                      <span>Blokir</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteEntry(entry)}
                                  title="Hapus email dari daftar akses"
                                  className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Active Workspace Members (from Open Mode or synced logins) */}
              {otherMembers.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-500" />
                    <span>4. Anggota Terhubung di Workspace ({otherMembers.length})</span>
                  </h3>
                  <div className="divide-y divide-neutral-200/70 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden bg-white dark:bg-neutral-900">
                    {otherMembers.map((member) => {
                      const isBusy = busyEntryId === member.uid;
                      return (
                        <div
                          key={member.uid}
                          className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {member.photoURL ? (
                              <img
                                src={member.photoURL}
                                alt={member.displayName}
                                className="w-7 h-7 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                {member.displayName[0]?.toUpperCase() || 'U'}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                                {member.displayName}
                              </p>
                              <p className="text-[10px] font-mono text-neutral-400 truncate">
                                ID: {member.uid.slice(0, 12)}...
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              disabled={isBusy}
                              value={member.appRole}
                              onChange={(e) =>
                                void handleChangeMemberRole(member, e.target.value as UserRole)
                              }
                              aria-label={`Ubah role anggota ${member.displayName}`}
                              className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                            >
                              <option value="viewer">Viewer</option>
                              <option value="lead">Lead</option>
                              <option value="manager">Manager</option>
                            </select>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleKickMember(member)}
                              title="Keluarkan dari daftar anggota aktif"
                              className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              Keluarkan
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Non-Manager Role Reference Table */
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                Tingkatan Role Akses
              </h3>
              <div className="space-y-2">
                {(['viewer', 'lead', 'manager'] as UserRole[]).map((roleKey) => {
                  const cfg = ROLE_CONFIGS[roleKey];
                  const isActive = currentRole === roleKey;
                  return (
                    <div
                      key={roleKey}
                      className={`p-3 rounded-xl border ${
                        isActive
                          ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/25'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-850/40'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                          {roleKey === 'viewer' ? (
                            <Eye className="w-3.5 h-3.5 text-neutral-500" />
                          ) : roleKey === 'lead' ? (
                            <Shield className="w-3.5 h-3.5 text-amber-500" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
                          )}
                          <span>{cfg.name}</span>
                        </span>
                        {isActive && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-600 text-white font-semibold">
                            Role Anda Saat Ini
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        {cfg.description}
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800/70 rounded-lg px-3 py-2">
                Sistem kata sandi telah dihapus. Hubungi Manager Engineering ({PRIMARY_MANAGER_DISPLAY_EMAIL})
                bila email Google Anda memerlukan peningkatan izin ke Lead atau Manager.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-neutral-50 dark:bg-neutral-800/40 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition-colors cursor-pointer clay-btn-primary"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
