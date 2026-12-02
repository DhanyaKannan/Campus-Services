import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../api/axios';
import AuthShell from '../components/AuthShell';

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const { forgotPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid college email address');
      return;
    }

    setSubmitting(true);
    try {
      const res = await forgotPassword(email.trim());
      setMessage(res.message);
      setEmail('');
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
          <h2 className="text-xl font-extrabold text-brand-ink">{t('auth.forgotTitle')}</h2>
          <p className="text-sm text-slate-500">{t('auth.forgotSubtitle')}</p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {message && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {message}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="forgot-email" className="block text-sm font-semibold text-slate-700">
            {t('auth.email')}
          </label>
          <input
            id="forgot-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@college.edu"
            className="campus-input mt-1.5"
          />
        </div>

        <button type="submit" disabled={submitting} className="campus-btn-primary w-full">
          {t('auth.sendResetLink')}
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
