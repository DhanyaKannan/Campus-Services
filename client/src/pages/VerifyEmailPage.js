import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../api/axios';
import LanguageToggle from '../components/LanguageToggle';

export default function VerifyEmailPage() {
  const { t } = useTranslation();
  const { verifyEmail, resendVerification } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const initialToken = searchParams.get('token') || '';
  const [token, setToken] = useState(initialToken);
  const [resendEmail, setResendEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | success | error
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="mb-6 flex w-full max-w-md items-center justify-end">
        <LanguageToggle />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <MailCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t('auth.verifyTitle')}</h2>
            <p className="text-sm text-slate-500">{t('auth.verifySubtitle')}</p>
          </div>
        </div>

        {status === 'success' && (
          <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {message}
          </div>
        )}

        <form onSubmit={handleManualVerify} className="mt-5 space-y-3">
          <label htmlFor="token" className="block text-sm font-medium text-slate-700">
            {t('auth.verifyTokenLabel')}
          </label>
          <input
            id="token"
            type="text"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          />
          <button
            type="submit"
            disabled={status === 'loading' || !token.trim()}
            className="min-h-[44px] w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
          >
            {status === 'loading' ? t('auth.verifying') : t('auth.verifyAction')}
          </button>
        </form>

        <form onSubmit={handleResend} className="mt-6 border-t border-slate-200 pt-5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t('auth.resendEmailLabel')}
          </p>
          <input
            type="email"
            value={resendEmail}
            onChange={(e) => setResendEmail(e.target.value)}
            placeholder="student@college.edu"
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          />
          <button
            type="submit"
            disabled={resending || !resendEmail.trim()}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            {t('auth.resendAction')}
          </button>
        </form>

        <p className="mt-5 text-center text-sm">
          <Link to="/login" className="font-semibold text-brand-600 hover:underline">
            {t('auth.loginLink')}
          </Link>
        </p>
      </div>
    </div>
  );
}
