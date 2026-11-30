import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Briefcase,
  Building2,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Phone,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LanguageToggle from './LanguageToggle';

export default function Layout({ children }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    {
      to: '/dashboard',
      label: t('nav.dashboard'),
      icon: LayoutDashboard,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/contacts',
      label: t('nav.managementContacts'),
      icon: Phone,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/workers',
      label: t('nav.maintenanceDirectory'),
      icon: Wrench,
      roles: ['warden', 'staff', 'admin'],
    },
    {
      to: '/complaints',
      end: true,
      label: t('nav.myComplaints'),
      icon: ClipboardList,
      roles: ['student'],
    },
    {
      to: '/complaints/new',
      label: t('nav.newComplaint'),
      icon: PlusCircle,
      roles: ['student'],
    },
    {
      to: '/complaints/queue',
      label: t('nav.complaintQueue'),
      icon: ClipboardList,
      roles: ['warden', 'admin'],
    },
    {
      to: '/food',
      end: true,
      label: t('nav.foodRescue'),
      icon: Utensils,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/food/my-claims',
      label: t('nav.myFoodClaims'),
      icon: ClipboardCheck,
      roles: ['student', 'staff', 'warden'],
    },
    {
      to: '/food/new',
      label: t('nav.postFood'),
      icon: PlusCircle,
      roles: ['warden', 'staff', 'admin'],
    },
    {
      to: '/food/manage',
      label: t('nav.manageFood'),
      icon: ClipboardCheck,
      roles: ['warden', 'staff', 'admin'],
    },
    {
      to: '/vendors',
      label: t('nav.eventVendors'),
      icon: Sparkles,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/freelancers',
      end: true,
      label: t('nav.freelancers'),
      icon: Briefcase,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/freelancers/me',
      label: t('nav.myFreelancerProfile'),
      icon: UserCheck,
      roles: ['student'],
    },
    {
      to: '/admin/console',
      label: t('nav.adminConsole'),
      icon: BarChart3,
      roles: ['admin'],
    },
    {
      to: '/admin/users',
      label: t('nav.adminUsers'),
      icon: Users,
      roles: ['admin'],
    },
  ].filter((item) => user && item.roles.includes(user.role));

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const renderNavLinks = (onClickItem) => (
    <nav className="flex flex-col gap-1.5">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold leading-tight text-slate-900">
                  {t('app.name')}
                </h1>
                <p className="hidden text-xs text-slate-500 sm:block">{t('app.subtitle')}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            {user && (
              <div className="hidden items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 md:flex">
                <ShieldCheck className="h-4 w-4 text-brand-600" />
                <span>{user.name}</span>
                <span className="rounded-md bg-brand-100 px-2 py-0.5 text-brand-700">
                  {t(`roles.${user.role}`)}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t('app.logout')}</span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
            {renderNavLinks(() => setMobileMenuOpen(false))}
          </div>
        )}
      </header>

      {/* Main Container */}
      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            {renderNavLinks()}
          </div>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
