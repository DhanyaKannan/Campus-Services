import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ClipboardList,
  Phone,
  Sparkles,
  Users,
  Utensils,
  Briefcase,
  Wrench,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatIST } from '../utils/date';

export default function DashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  const activeCards = [
    {
      to: '/contacts',
      title: t('dashboard.cards.contactsTitle'),
      desc: t('dashboard.cards.contactsDesc'),
      icon: Phone,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/workers',
      title: t('dashboard.cards.workersTitle'),
      desc: t('dashboard.cards.workersDesc'),
      icon: Wrench,
      roles: ['warden', 'staff', 'admin'],
    },
    {
      to: '/complaints',
      title: t('dashboard.cards.complaintsTitle'),
      desc: t('dashboard.cards.complaintsDesc'),
      icon: ClipboardList,
      roles: ['student'],
    },
    {
      to: '/complaints/queue',
      title: t('nav.complaintQueue'),
      desc: t('dashboard.cards.complaintQueueDesc'),
      icon: ClipboardList,
      roles: ['warden', 'admin'],
    },
    {
      to: '/food',
      title: t('dashboard.cards.foodRescueTitle'),
      desc: t('dashboard.cards.foodRescueDesc'),
      icon: Utensils,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/vendors',
      title: t('dashboard.cards.vendorsTitle'),
      desc: t('dashboard.cards.vendorsDesc'),
      icon: Sparkles,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/freelancers',
      title: t('dashboard.cards.freelancersTitle'),
      desc: t('dashboard.cards.freelancersDesc'),
      icon: Briefcase,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/admin/console',
      title: t('dashboard.cards.adminConsoleTitle'),
      desc: t('dashboard.cards.adminConsoleDesc'),
      icon: Users,
      roles: ['admin'],
    },
    {
      to: '/admin/users',
      title: t('dashboard.cards.usersTitle'),
      desc: t('dashboard.cards.usersDesc'),
      icon: Users,
      roles: ['admin'],
    },
  ].filter((c) => user && c.roles.includes(user.role));

  const upcomingCards = [];

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {t('dashboard.welcome', { name: user?.name || '' })}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {t('dashboard.roleInfo', { role: t(`roles.${user?.role}`) })}
              {user?.role === 'student' && user?.hostelBlock
                ? ` • ${t('dashboard.hostelBlockInfo', { block: user.hostelBlock })}`
                : ''}
              {user?.role === 'warden' && user?.hostelBlocks?.length
                ? ` • ${t('dashboard.hostelBlocksInfo', { blocks: user.hostelBlocks.join(', ') })}`
                : ''}
            </p>
          </div>
          {user?.createdAt && (
            <div className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs text-slate-600">
              IST: {formatIST(new Date())}
            </div>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-base font-bold text-slate-800">{t('dashboard.activeModules')}</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.to}
                to={card.to}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300 hover:shadow-md"
              >
                <div>
                  <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900">{card.title}</h4>
                  <p className="mt-1.5 text-sm text-slate-600">{card.desc}</p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600">
                  <span>Open</span>
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {upcomingCards.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-base font-bold text-slate-800">{t('dashboard.upcomingModules')}</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {upcomingCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-5"
                >
                  <div className="flex items-start gap-4">
                    <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-semibold text-slate-800">{card.title}</h4>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                          {t('dashboard.comingSoon')}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">{card.desc}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
