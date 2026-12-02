import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../api/axios';
import AuthShell from '../components/AuthShell';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const { resetPassword } = useAuth();
  const [searchParams] = useSearchParams();

  const [token, setToken] = useState(searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!token.trim()) {
      setError('Reset token is required');
      return;
    }
    if (!PASSWORD_REGEX.test(password)) {
      setError(t('auth.passwordHint'));
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword({ token: token.trim(), password });
      setSuccess(true);
      setPassword('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-primarySoft text-brand-primary">
          <KeyRound className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-brand-ink">{t('auth.resetTitle')}</h2>
          <p className="text-sm text-slate-500">{t('auth.resetSubtitle')}</p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {success && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{t('auth.resetSuccess')}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="reset-token" className="block text-sm font-semibold text-slate-700">
            {t('auth.resetTokenLabel')}
          </label>
          <input
            id="reset-token"
            type="text"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="campus-input mt-1.5"
          />
        </div>

        <div>
          <label htmlFor="new-password" className="block text-sm font-semibold text-slate-700">
            {t('auth.newPassword')}
          </label>
          <input
            id="new-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="campus-input mt-1.5"
          />
          <p className="mt-1 text-xs text-slate-500">{t('auth.passwordHint')}</p>
        </div>

        <button type="submit" disabled={submitting} className="campus-btn-primary w-full">
          {t('auth.resetAction')}
        </button>
      </form>

      <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm">
        <Link to="/login" className="font-semibold text-brand-primary hover:underline">
          {t('auth.loginLink')}
        </Link>
      </p>
    </AuthShell>
  );
}
