import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  Building2,
  ClipboardList,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LanguageToggle from '../components/LanguageToggle';

export default function LandingPage() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();

  const serviceCards = [
    {
      title: t('landing.services.contactsTitle'),
      desc: t('landing.services.contactsDesc'),
      icon: Phone,
    },
    {
      title: t('landing.services.complaintsTitle'),
      desc: t('landing.services.complaintsDesc'),
      icon: ClipboardList,
    },
    {
      title: t('landing.services.foodTitle'),
      desc: t('landing.services.foodDesc'),
      icon: Utensils,
    },
    {
      title: t('landing.services.vendorsTitle'),
      desc: t('landing.services.vendorsDesc'),
      icon: Sparkles,
    },
    {
      title: t('landing.services.freelancersTitle'),
      desc: t('landing.services.freelancersDesc'),
      icon: Briefcase,
    },
  ];

  const audienceCards = [
    {
      title: t('landing.who.studentTitle'),
      desc: t('landing.who.studentDesc'),
      icon: Users,
    },
    {
      title: t('landing.who.wardenTitle'),
      desc: t('landing.who.wardenDesc'),
      icon: ShieldCheck,
    },
    {
      title: t('landing.who.staffTitle'),
      desc: t('landing.who.staffDesc'),
      icon: Utensils,
    },
    {
      title: t('landing.who.adminTitle'),
      desc: t('landing.who.adminDesc'),
      icon: Wrench,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight text-slate-900">{t('app.name')}</h1>
              <p className="hidden text-xs text-slate-500 sm:block">{t('app.subtitle')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
              >
                {t('landing.goToDashboard')}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {t('landing.signIn')}
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  {t('landing.getStarted')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-gradient-to-br from-brand-900 via-brand-700 to-brand-600 px-4 py-16 text-white sm:px-6">
        <div className="mx-auto max-w-4xl text-center">
          <span className="inline-block rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-wide">
            {t('landing.badge')}
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
            {t('landing.heroTitle')}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base text-brand-100 sm:text-lg">
            {t('landing.heroSubtitle')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-white px-6 text-sm font-bold text-brand-700 shadow-sm hover:bg-brand-50"
              >
                {t('landing.goToDashboard')}
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-white px-6 text-sm font-bold text-brand-700 shadow-sm hover:bg-brand-50"
                >
                  {t('landing.getStarted')}
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-white/40 px-6 text-sm font-semibold text-white hover:bg-white/10"
                >
                  {t('landing.signIn')}
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 5 Service Cards */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h3 className="text-center text-2xl font-bold text-slate-900">
          {t('landing.servicesTitle')}
        </h3>
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {serviceCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h4 className="text-base font-bold text-slate-900">{card.title}</h4>
                <p className="mt-2 text-sm text-slate-600">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Who Can Use It */}
      <section className="border-y border-slate-200 bg-white px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h3 className="text-center text-2xl font-bold text-slate-900">
            {t('landing.whoTitle')}
          </h3>
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {audienceCards.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-2xl bg-slate-50 p-5">
                  <Icon className="h-6 w-6 text-brand-600" />
                  <h4 className="mt-3 text-base font-bold text-slate-900">{item.title}</h4>
                  <p className="mt-1.5 text-sm text-slate-600">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Guide & Contact Footer (no phone numbers or fake stats) */}
      <footer className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h3 className="text-lg font-bold text-slate-900">{t('landing.guideTitle')}</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>{t('landing.guideStep1')}</li>
            <li>{t('landing.guideStep2')}</li>
            <li>{t('landing.guideStep3')}</li>
          </ul>
          <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            {t('landing.footerNote')}
          </p>
        </div>
      </footer>
    </div>
  );
}
