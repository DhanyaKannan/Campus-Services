import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Camera, KeyRound, LogOut, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PrivatePhoto from '../components/PrivatePhoto';
import { formatIST } from '../utils/date';

export default function ProfilePage() {
  const { t } = useTranslation();
  const { user, refreshUser, updateProfile, changePassword, logoutAll } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoConsent, setPhotoConsent] = useState(Boolean(user?.profilePhotoConsent));
  const [photoBusy, setPhotoBusy] = useState(false);

  useEffect(() => {
    refreshUser().catch(() => {});
  }, [refreshUser]);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  async function handleProfileSubmit(e) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({ name: name.trim(), phone: phone.trim() });
      showToast(t('profile.profileUpdated'), 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast(t('profile.passwordMismatch'), 'error');
      return;
    }
    setChangingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(t('profile.passwordChanged'), 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleLogoutAll() {
    setLoggingOutAll(true);
    try {
      await logoutAll();
      showToast(t('profile.loggedOutAll'), 'info');
      navigate('/login');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setLoggingOutAll(false);
    }
  }

  async function handlePhotoUpload(e) {
    e.preventDefault();
    if (!photoFile) return;
    setPhotoBusy(true);
    try {
      const fd = new FormData();
      fd.append('photo', photoFile);
      fd.append('consent', String(photoConsent));
      await api.post('/auth/profile-photo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPhotoFile(null);
      await refreshUser();
      showToast(t('outPass.photoSaved'), 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handlePhotoRemove() {
    setPhotoBusy(true);
    try {
      await api.delete('/auth/profile-photo');
      setPhotoConsent(false);
      await refreshUser();
      showToast(t('outPass.photoRemoved'), 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setPhotoBusy(false);
    }
  }

  if (!user) return null;

  const isClaimBlocked =
    user.claimBlockedUntil && new Date(user.claimBlockedUntil).getTime() > Date.now();
  const blocksLabel = user.hostelBlocks?.length
    ? user.hostelBlocks.join(', ')
    : user.hostelBlock || '-';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('profile.title')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('profile.subtitle')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Account Details & Profile Form */}
        <section className="campus-card p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-primarySoft text-brand-primary">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-brand-ink">{t('profile.accountDetails')}</h3>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs">
            <div>
              <p className="font-medium text-slate-500">{t('profile.role')}</p>
              <p className="mt-0.5 font-bold text-slate-900">{t(`roles.${user.role}`)}</p>
            </div>
            <div>
              <p className="font-medium text-slate-500">{t('profile.hostelBlock')}</p>
              <p className="mt-0.5 font-bold text-slate-900">{blocksLabel}</p>
            </div>
            {user.role === 'student' && (
              <>
                <div>
                  <p className="font-medium text-slate-500">{t('hostel.rollNumber')}</p>
                  <p className="mt-0.5 font-bold text-slate-900">{user.rollNumber || '-'}</p>
                </div>
                <div>
                  <p className="font-medium text-slate-500">{t('hostel.allocationStatus')}</p>
                  <p
                    className={`mt-0.5 font-bold ${
                      user.allocationStatus === 'pending' ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {t(`hostel.${user.allocationStatus || 'legacy'}`)}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-slate-500">{t('hostel.roomNumber')}</p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {user.roomNumber ? `${user.roomNumber}${user.roomType ? ` (${user.roomType})` : ''}` : '-'}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-slate-500">{t('hostel.level')}</p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {user.level
                      ? `${user.level}${user.hostelType ? ` • ${t(`hostel.${user.hostelType}`)}` : ''}`
                      : '-'}
                  </p>
                </div>
              </>
            )}
            <div>
              <p className="font-medium text-slate-500">{t('profile.noShowStrikes')}</p>
              <p className="mt-0.5 font-bold text-slate-900">{user.noShowStrikes || 0} / 3</p>
            </div>
            <div>
              <p className="font-medium text-slate-500">{t('profile.foodRescueStatus')}</p>
              <p
                className={`mt-0.5 font-bold ${
                  isClaimBlocked ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {isClaimBlocked ? t('profile.blocked') : t('profile.goodStanding')}
              </p>
            </div>
          </div>

          {user.role === 'student' && user.allocationStatus === 'pending' && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">{t('hostel.pendingAllocationTitle')}</p>
                <p className="mt-0.5">{t('hostel.pendingAllocationDesc')}</p>
              </div>
            </div>
          )}

          {isClaimBlocked && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>
                {t('profile.claimBlockedUntil', { date: formatIST(user.claimBlockedUntil) })}
              </span>
            </div>
          )}

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('auth.name')}
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="campus-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {t('auth.phone')}
              </label>
              <input
                type="tel"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-9876543210"
                className="campus-input"
              />
            </div>

            <button type="submit" disabled={savingProfile} className="campus-btn-primary w-full">
              {savingProfile ? t('common.loading') : t('profile.saveChanges')}
            </button>
          </form>
        </section>

        {/* Security & Sessions */}
        <div className="space-y-6">
          <section className="campus-card p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-primarySoft text-brand-primary">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-brand-ink">
                  {t('profile.changePasswordTitle')}
                </h3>
                <p className="text-xs text-slate-500">{t('profile.changePasswordHint')}</p>
              </div>
            </div>

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t('profile.currentPassword')}
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="campus-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t('profile.newPassword')}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="campus-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {t('profile.confirmPassword')}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="campus-input"
                />
              </div>

              <button
                type="submit"
                disabled={changingPassword}
                className="campus-btn-primary w-full"
              >
                {changingPassword ? t('common.loading') : t('profile.updatePassword')}
              </button>
            </form>
          </section>

          <section className="campus-card p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('profile.sessionsTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600">{t('profile.sessionsDesc')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogoutAll}
                disabled={loggingOutAll}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                <span>{t('profile.logoutAllDevices')}</span>
              </button>
            </div>
          </section>

          {user.role === 'student' && (
            <section className="campus-card p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primarySoft text-brand-primary">
                  <Camera className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold text-brand-ink">
                  {t('outPass.photoSectionTitle')}
                </h3>
              </div>

              {user.profilePhoto?.fileId && (
                <div className="flex items-center gap-4">
                  <PrivatePhoto
                    fileId={user.profilePhoto.fileId}
                    className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                  />
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={handlePhotoRemove}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('outPass.photoRemove')}</span>
                  </button>
                </div>
              )}

              <form onSubmit={handlePhotoUpload} className="space-y-3">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600"
                />
                <label className="flex items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={photoConsent}
                    onChange={(e) => setPhotoConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
                  />
                  <span>{t('outPass.photoConsentText')}</span>
                </label>
                <button
                  type="submit"
                  disabled={photoBusy || !photoFile || !photoConsent}
                  className="campus-btn-primary w-full"
                >
                  {t('outPass.photoUpload')}
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
