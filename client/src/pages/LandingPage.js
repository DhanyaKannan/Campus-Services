import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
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
      iconClass: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70',
      accent: 'from-emerald-500 to-teal-500',
    },
    {
      title: t('landing.services.complaintsTitle'),
      desc: t('landing.services.complaintsDesc'),
      icon: ClipboardList,
      iconClass: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70',
      accent: 'from-amber-500 to-orange-500',
    },
    {
      title: t('landing.services.foodTitle'),
      desc: t('landing.services.foodDesc'),
      icon: Utensils,
      iconClass: 'bg-teal-50 text-teal-600 ring-1 ring-teal-200/70',
      accent: 'from-teal-500 to-emerald-500',
    },
    {
      title: t('landing.services.vendorsTitle'),
      desc: t('landing.services.vendorsDesc'),
      icon: Sparkles,
      iconClass: 'bg-brand-accent/20 text-brand-accentText ring-1 ring-brand-accent/40',
      accent: 'from-brand-primary to-brand-accent',
    },
    {
      title: t('landing.services.freelancersTitle'),
      desc: t('landing.services.freelancersDesc'),
      icon: Briefcase,
      iconClass: 'bg-info/15 text-info ring-1 ring-info/30',
      accent: 'from-info to-brand-primary',
    },
  ];

  const audienceCards = [
    {
      title: t('landing.who.studentTitle'),
      desc: t('landing.who.studentDesc'),
      icon: Users,
      badgeClass: 'bg-brand-primarySoft text-brand-primaryDark',
    },
    {
      title: t('landing.who.wardenTitle'),
      desc: t('landing.who.wardenDesc'),
      icon: ShieldCheck,
      badgeClass: 'bg-emerald-50 text-emerald-700',
    },
    {
      title: t('landing.who.staffTitle'),
      desc: t('landing.who.staffDesc'),
      icon: Utensils,
      badgeClass: 'bg-amber-50 text-amber-800',
    },
    {
      title: t('landing.who.adminTitle'),
      desc: t('landing.who.adminDesc'),
      icon: Wrench,
      badgeClass: 'bg-brand-accent/25 text-brand-accentText',
    },
  ];

  return (
    <div className="min-h-screen text-brand-ink">
      {/* Glassmorphic Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-brand-cream/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary text-white shadow-sm shadow-brand-primary/25">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-brand-ink">
                {t('app.name')}
              </h1>
              <p className="hidden text-xs text-slate-600 sm:block">{t('app.subtitle')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            {isAuthenticated ? (
              <Link to="/dashboard" className="campus-btn-primary">
                <span>{t('landing.goToDashboard')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  {t('landing.signIn')}
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 py-2.5 text-sm font-bold text-brand-accentText shadow-sm transition hover:brightness-95 active:scale-[0.99]"
                >
                  {t('landing.getStarted')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-primaryDark via-brand-primary to-brand-primaryDark px-4 py-20 text-white sm:px-6">
        <div className="pointer-events-none absolute left-1/4 top-0 h-72 w-72 -translate-y-1/2 rounded-full bg-brand-accent/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 right-1/4 h-72 w-72 translate-y-1/3 rounded-full bg-brand-accent/15 blur-3xl" />

        <div className="relative mx-auto max-w-4xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider backdrop-blur-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-accent" />
            <span>{t('landing.badge')}</span>
          </span>

          <h2 className="mt-6 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            {t('landing.heroTitle')}
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-brand-cream sm:text-lg">
            {t('landing.heroSubtitle')}
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-white px-7 text-sm font-bold text-brand-primaryDark shadow-lg transition hover:-translate-y-0.5 hover:bg-brand-cream"
              >
                <span>{t('landing.goToDashboard')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-brand-accent px-7 text-sm font-bold text-brand-accentText shadow-lg transition hover:-translate-y-0.5 hover:brightness-95"
                >
                  <span>{t('landing.getStarted')}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-[48px] items-center rounded-xl border border-white/30 bg-white/10 px-7 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
                >
                  {t('landing.signIn')}
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 5 Service Cards */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <h3 className="text-2xl font-extrabold tracking-tight text-brand-ink sm:text-3xl">
            {t('landing.servicesTitle')}
          </h3>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {serviceCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="campus-card-interactive group relative overflow-hidden p-6"
              >
                <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.accent}`} />
                <div
                  className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl transition group-hover:scale-105 ${card.iconClass}`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <h4 className="text-base font-bold text-slate-900">{card.title}</h4>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Who Can Use It */}
      <section className="border-y border-slate-200/80 bg-white/80 px-4 py-16 backdrop-blur-sm sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h3 className="text-center text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {t('landing.whoTitle')}
          </h3>
          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {audienceCards.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="campus-card p-5 transition hover:border-slate-300 hover:shadow-md"
                >
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${item.badgeClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h4 className="mt-4 text-base font-bold text-slate-900">{item.title}</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Guide & Contact Footer (no phone numbers or fake stats) */}
      <footer className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-6 shadow-soft sm:p-8">
          <h3 className="text-lg font-extrabold text-slate-900">{t('landing.guideTitle')}</h3>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t('landing.guideStep1')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t('landing.guideStep2')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t('landing.guideStep3')}</span>
            </li>
          </ul>
          <p className="mt-6 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
            {t('landing.footerNote')}
          </p>
        </div>
      </footer>
    </div>
  );
}
