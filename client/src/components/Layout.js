import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Briefcase,
  Building2,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Phone,
  PlusCircle,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  UserCheck,
  Users,
  Utensils,
  UtensilsCrossed,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LanguageToggle from './LanguageToggle';
import NotificationBell from './NotificationBell';

function getRoleBadgeStyle(role) {
  switch (role) {
    case 'admin':
      return 'bg-brand-primarySoft text-brand-primaryDark';
    case 'warden':
      return 'bg-emerald-100 text-emerald-900';
    case 'staff':
      return 'bg-amber-100 text-amber-900';
    case 'security':
      return 'bg-info/15 text-info';
    case 'office':
      return 'bg-brand-accent/25 text-brand-accentText';
    default:
      return 'bg-brand-primarySoft text-brand-primaryDark';
  }
}

export default function Layout({ children }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    {
      to: '/gate',
      end: true,
      label: t('nav.gateVerify'),
      icon: QrCode,
      roles: ['security'],
    },
    {
      to: '/gate/out',
      label: t('nav.gateCurrentlyOut'),
      icon: ClipboardList,
      roles: ['security'],
    },
    {
      to: '/gate/overdue',
      label: t('nav.gateOverdue'),
      icon: ShieldAlert,
      roles: ['security'],
    },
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
      to: '/outpass',
      label: t('nav.myOutPass'),
      icon: KeyRound,
      roles: ['student'],
    },
    {
      to: '/outpass/register',
      label: t('nav.outPassRegister'),
      icon: FileSpreadsheet,
      roles: ['warden', 'admin'],
    },
    {
      to: '/notices',
      label: t('nav.notices'),
      icon: Megaphone,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/mess',
      end: true,
      label: t('nav.messMenu'),
      icon: UtensilsCrossed,
      roles: ['student'],
    },
    {
      to: '/mess/manage',
      label: t('nav.manageMess'),
      icon: UtensilsCrossed,
      roles: ['staff', 'admin'],
    },
    {
      to: '/attendance',
      label: t('nav.attendance'),
      icon: ShieldCheck,
      roles: ['student', 'warden', 'admin'],
    },
    {
      to: '/fees',
      label: t('nav.fees'),
      icon: IndianRupee,
      roles: ['student', 'warden', 'office', 'admin'],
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
    {
      to: '/admin/hostel',
      label: t('nav.adminHostel'),
      icon: Building2,
      roles: ['admin'],
    },
    {
      to: '/profile',
      label: t('nav.profile'),
      icon: UserIcon,
      roles: ['student', 'warden', 'staff', 'admin'],
    },
  ].filter((item) => user && item.roles.includes(user.role));

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const userInitial = (user?.name || 'U').trim().charAt(0).toUpperCase();

  const renderNavLinks = (onClickItem) => (
    <nav className="flex flex-col gap-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClickItem}
              className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'bg-brand-primary text-white shadow-sm shadow-brand-primary/20'
                  : 'text-slate-700 hover:bg-white/75 hover:text-brand-ink'
              }`
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-brand-cream/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to={user?.role === 'security' ? '/gate' : '/dashboard'} className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary text-white shadow-sm shadow-brand-primary/25">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold leading-tight tracking-tight text-brand-ink">
                  {t('app.name')}
                </h1>
                <p className="hidden text-xs text-slate-600 sm:block">{t('app.subtitle')}</p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            {user && user.role !== 'security' && <NotificationBell />}
            {user && user.role === 'security' && (
              <div className="hidden items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/85 py-1.5 pl-2 pr-3 text-xs font-semibold text-slate-700 md:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-primary text-xs font-bold text-white">
                  {userInitial}
                </span>
                <span className="max-w-[140px] truncate">{user.name}</span>
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${getRoleBadgeStyle(user.role)}`}>
                  {t(`roles.${user.role}`)}
                </span>
              </div>
            )}
            {user && user.role !== 'security' && (
              <Link
                to="/profile"
                className="hidden items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/85 py-1.5 pl-2 pr-3 text-xs font-semibold text-slate-700 transition hover:border-brand-primary/30 hover:bg-brand-primarySoft/60 md:flex"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-primary text-xs font-bold text-white">
                  {userInitial}
                </span>
                <span className="max-w-[140px] truncate">{user.name}</span>
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${getRoleBadgeStyle(user.role)}`}>
                  {t(`roles.${user.role}`)}
                </span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t('app.logout')}</span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-brand-cream px-4 py-3 shadow-lg lg:hidden">
            {renderNavLinks(() => setMobileMenuOpen(false))}
          </div>
        )}
      </header>

      {/* Main Container */}
      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-24 rounded-2xl border border-slate-200/90 bg-brand-cream/85 p-3 shadow-soft backdrop-blur-sm transition-all duration-200">
            {renderNavLinks()}
          </div>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
