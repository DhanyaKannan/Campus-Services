import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../api/axios';
import AuthShell from '../components/AuthShell';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const ROLL_REGEX = /^[A-Za-z0-9/_-]{2,40}$/;

export default function RegisterPage() {
  const { t } = useTranslation();
  const { register } = useAuth();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    rollNumber: '',
    phone: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validate() {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Name must be at least 2 characters';
    if (!form.email.trim() || !form.email.includes('@')) next.email = 'Valid email is required';
    if (!PASSWORD_REGEX.test(form.password)) {
      next.password = t('auth.passwordHint');
    }
    if (!ROLL_REGEX.test(form.rollNumber.trim())) {
      next.rollNumber = 'Roll number must be 2–40 characters (letters, digits, /, _, -)';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        rollNumber: form.rollNumber.trim().toUpperCase(),
        phone: form.phone.trim(),
      });
      setSuccessMsg(t('auth.verificationSent'));
      showToast(t('auth.verificationSent'), 'success');
      setForm({ name: '', email: '', password: '', rollNumber: '', phone: '' });
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
        {t('auth.registerTitle')}
      </h2>
      <p className="mt-1 text-sm text-slate-500">{t('auth.registerSubtitle')}</p>

      {formError && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {formError}
        </div>
      )}

      {successMsg && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {successMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="name" className="block text-sm font-semibold text-slate-700">
            {t('auth.name')}
          </label>
          <input
            id="name"
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="campus-input mt-1.5"
          />
          {errors.name && <p className="mt-1 text-xs font-medium text-rose-600">{errors.name}</p>}
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-semibold text-slate-700">
            {t('auth.email')}
          </label>
          <input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="campus-input mt-1.5"
            placeholder="student@college.edu"
          />
          {errors.email && <p className="mt-1 text-xs font-medium text-rose-600">{errors.email}</p>}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-semibold text-slate-700">
            {t('auth.password')}
          </label>
          <input
            id="password"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="campus-input mt-1.5"
          />
          <p className="mt-1 text-xs text-slate-500">{t('auth.passwordHint')}</p>
          {errors.password && (
            <p className="mt-1 text-xs font-medium text-rose-600">{errors.password}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="rollNumber" className="block text-sm font-semibold text-slate-700">
              {t('auth.rollNumber')}
            </label>
            <input
              id="rollNumber"
              type="text"
              value={form.rollNumber}
              onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
              className="campus-input mt-1.5 uppercase"
              placeholder="24CS001"
            />
            <p className="mt-1 text-xs text-slate-500">{t('auth.rollNumberHint')}</p>
            {errors.rollNumber && (
              <p className="mt-1 text-xs font-medium text-rose-600">{errors.rollNumber}</p>
            )}
          </div>

          <div>
            <label htmlFor="phone" className="block text-sm font-semibold text-slate-700">
              {t('auth.phone')}
            </label>
            <input
              id="phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="campus-input mt-1.5"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 py-2.5 text-sm font-bold text-brand-accentText shadow-sm transition hover:brightness-95 active:scale-[0.99] disabled:opacity-60"
        >
          <UserPlus className="h-4 w-4" />
          <span>{submitting ? t('auth.creatingAccount') : t('auth.createAccount')}</span>
        </button>
      </form>

      <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
        {t('auth.hasAccount')}{' '}
        <Link to="/login" className="font-semibold text-brand-primary hover:underline">
          {t('auth.loginLink')}
        </Link>
      </p>
    </AuthShell>
  );
}
