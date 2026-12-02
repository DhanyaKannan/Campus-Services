import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../api/axios';
import AuthShell from '../components/AuthShell';

export default function VerifyEmailPage() {
  const { t } = useTranslation();
  const { verifyEmail, resendVerification } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const initialToken = searchParams.get('token') || '';
  const [token, setToken] = useState(initialToken);
  const [resendEmail, setResendEmail] = useState('');
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    async function runVerify() {
      setStatus('loading');
      try {
        await verifyEmail(initialToken);
        if (!active) return;
        setStatus('success');
        setMessage(t('auth.verifySuccess'));
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setMessage(getErrorMessage(err));
      }
    }
    runVerify();
    return () => {
      active = false;
    };
  }, [initialToken, t, verifyEmail]);

  async function handleManualVerify(e) {
    e.preventDefault();
    if (!token.trim()) return;
    setStatus('loading');
    setMessage('');
    try {
      await verifyEmail(token.trim());
      setStatus('success');
      setMessage(t('auth.verifySuccess'));
      showToast(t('auth.verifySuccess'), 'success');
    } catch (err) {
      setStatus('error');
      setMessage(getErrorMessage(err));
    }
  }

  async function handleResend(e) {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setResending(true);
    try {
      const res = await resendVerification(resendEmail.trim());
      showToast(res.message || t('auth.verificationSent'), 'success');
      setResendEmail('');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthShell>
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-primarySoft text-brand-primary">
          <MailCheck className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-brand-ink">{t('auth.verifyTitle')}</h2>
          <p className="text-sm text-slate-500">{t('auth.verifySubtitle')}</p>
        </div>
      </div>

      {status === 'success' && (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {status === 'error' && (
        <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
          {message}
        </div>
      )}

      <form onSubmit={handleManualVerify} className="mt-6 space-y-3">
        <label htmlFor="token" className="block text-sm font-semibold text-slate-700">
          {t('auth.verifyTokenLabel')}
        </label>
        <input
          id="token"
          type="text"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className="campus-input"
        />
        <button
          type="submit"
          disabled={status === 'loading' || !token.trim()}
          className="campus-btn-primary w-full"
        >
          {status === 'loading' ? t('auth.verifying') : t('auth.verifyAction')}
        </button>
      </form>

      <form onSubmit={handleResend} className="mt-6 space-y-3 border-t border-slate-100 pt-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t('auth.resendEmailLabel')}
        </p>
        <input
          type="email"
          value={resendEmail}
          onChange={(e) => setResendEmail(e.target.value)}
          placeholder="student@college.edu"
          className="campus-input"
        />
        <button
          type="submit"
          disabled={resending || !resendEmail.trim()}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
        >
          {t('auth.resendAction')}
        </button>
      </form>

      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="font-semibold text-brand-primary hover:underline">
          {t('auth.loginLink')}
        </Link>
      </p>
    </AuthShell>
  );
}
