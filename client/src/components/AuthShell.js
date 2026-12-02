import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, CheckCircle2, ShieldCheck } from 'lucide-react';
import LanguageToggle from './LanguageToggle';

/**
 * Shared visual shell for authentication pages (preserves all existing form logic).
 */
export default function AuthShell({ children }) {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen flex-col justify-between bg-brand-surface px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 transition hover:opacity-90">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary text-white shadow-sm shadow-brand-primary/25">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-base font-bold leading-tight text-brand-ink">
              {t('app.name')}
            </span>
            <span className="hidden text-xs text-slate-500 sm:block">{t('app.subtitle')}</span>
          </div>
        </Link>
        <LanguageToggle />
      </div>

      <div className="mx-auto my-8 grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-elevated lg:grid-cols-12">
        {/* Left Feature Spotlight (Desktop) */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-primaryDark via-brand-primary to-brand-primaryDark p-10 text-white lg:col-span-5 lg:flex">
          <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-16 h-64 w-64 rounded-full bg-brand-accent/20 blur-2xl" />

          <div className="relative space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide backdrop-blur-sm">
              <ShieldCheck className="h-3.5 w-3.5 text-brand-accent" />
              <span>{t('landing.badge')}</span>
            </span>
            <h1 className="text-2xl font-extrabold leading-snug">{t('landing.heroTitle')}</h1>
            <p className="text-sm leading-relaxed text-brand-cream">{t('landing.heroSubtitle')}</p>
          </div>

          <ul className="relative space-y-3 text-xs font-medium text-brand-cream">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
              <span>{t('landing.services.contactsTitle')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
              <span>{t('landing.services.complaintsTitle')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
              <span>{t('landing.services.foodTitle')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
              <span>
                {t('landing.services.vendorsTitle')} &amp; {t('landing.services.freelancersTitle')}
              </span>
            </li>
          </ul>
        </div>

        {/* Right Form Container */}
        <div className="p-6 sm:p-10 lg:col-span-7">{children}</div>
      </div>

      <p className="text-center text-xs text-slate-400">{t('landing.footerNote')}</p>
    </div>
  );
}
