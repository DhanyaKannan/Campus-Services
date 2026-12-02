import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../api/axios';
import AuthShell from '../components/AuthShell';

export default function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const redirectTo = location.state?.from?.pathname || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validate() {
    const errors = {};
    if (!email.trim() || !email.includes('@')) {
      errors.email = 'Enter a valid college email address';
    }
    if (!password) {
      errors.password = 'Password is required';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      showToast(t('auth.signIn'), 'success');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const msg = getErrorMessage(err);
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
        {t('auth.loginTitle')}
      </h2>
      <p className="mt-1 text-sm text-slate-500">{t('auth.loginSubtitle')}</p>

      {formError && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-semibold text-slate-700">
            {t('auth.email')}
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="campus-input mt-1.5"
            placeholder="student@college.edu"
          />
          {fieldErrors.email && (
            <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.email}</p>
          )}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-semibold text-slate-700">
            {t('auth.password')}
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="campus-input mt-1.5"
          />
          {fieldErrors.password && (
            <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.password}</p>
          )}
        </div>

        <button type="submit" disabled={submitting} className="campus-btn-primary w-full">
          <LogIn className="h-4 w-4" />
          <span>{submitting ? t('auth.signingIn') : t('auth.signIn')}</span>
        </button>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-5 text-sm text-slate-600">
        <span>
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="font-semibold text-brand-primary hover:underline">
            {t('auth.registerLink')}
          </Link>
        </span>
        <div className="flex items-center gap-3">
          <Link to="/forgot-password" className="font-medium text-slate-600 hover:text-brand-primary hover:underline">
            {t('auth.forgotPasswordLink')}
          </Link>
          <Link to="/verify-email" className="font-medium text-slate-600 hover:text-brand-primary hover:underline">
            {t('auth.verifyAction')}
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
