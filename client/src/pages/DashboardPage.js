import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  IndianRupee,
  KeyRound,
  Megaphone,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
  UtensilsCrossed,
  Wrench,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatIST } from '../utils/date';
import WardenLeaveModal from '../components/WardenLeaveModal';
import { statusBadgeClass } from './MyComplaintsPage';

export default function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [wardenToday, setWardenToday] = useState(null);
  const [wardenLoading, setWardenLoading] = useState(false);
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [noticeHighlights, setNoticeHighlights] = useState({ banners: [], upcomingEvents: [] });
  const [studentMessData, setStudentMessData] = useState(null);
  const [messLoading, setMessLoading] = useState(false);

  const loadWardenToday = useCallback(async () => {
    if (user?.role !== 'warden') return;
    setWardenLoading(true);
    try {
      const res = await api.get('/hostel/warden/dashboard');
      setWardenToday(res.data?.data?.today || null);
    } catch {
      setWardenToday(null);
    } finally {
      setWardenLoading(false);
    }
  }, [user?.role]);

  const loadDashboardExtras = useCallback(async () => {
    if (!user || user.role === 'security') return;
    if (user.role === 'student' && user.allocationStatus === 'pending') return;

    try {
      const nRes = await api.get('/notices/highlights');
      setNoticeHighlights(nRes.data?.data || { banners: [], upcomingEvents: [] });
    } catch {
      setNoticeHighlights({ banners: [], upcomingEvents: [] });
    }

    if (user.role === 'student') {
      setMessLoading(true);
      try {
        const mRes = await api.get('/mess/student/menus');
        setStudentMessData(mRes.data?.data || null);
      } catch {
        setStudentMessData(null);
      } finally {
        setMessLoading(false);
      }
    }
  }, [user]);

  useEffect(() => {
    loadWardenToday();
    loadDashboardExtras();
  }, [loadWardenToday, loadDashboardExtras]);

  if (user?.role === 'security') {
    return <Navigate to="/gate" replace />;
  }
  if (user?.role === 'office') {
    return <Navigate to="/fees" replace />;
  }

  async function handleOutPassDecision(passId, decision) {
    let reason = '';
    if (decision === 'reject') {
      reason = window.prompt(t('outPass.rejectReasonPrompt')) || '';
      if (!reason.trim()) return;
    }
    try {
      await api.patch(`/outpasses/${passId}/decide`, { decision, reason });
      showToast(t('outPass.decidedMsg'), 'success');
      loadWardenToday();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  const activeCards = [
    {
      to: '/contacts',
      title: t('dashboard.cards.contactsTitle'),
      desc: t('dashboard.cards.contactsDesc'),
      icon: Phone,
      iconStyle: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70',
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/workers',
      title: t('dashboard.cards.workersTitle'),
      desc: t('dashboard.cards.workersDesc'),
      icon: Wrench,
      iconStyle: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70',
      roles: ['warden', 'staff', 'admin'],
    },
    {
      to: '/complaints',
      title: t('dashboard.cards.complaintsTitle'),
      desc: t('dashboard.cards.complaintsDesc'),
      icon: ClipboardList,
      iconStyle: 'bg-orange-50 text-orange-600 ring-1 ring-orange-200/70',
      roles: ['student'],
    },
    {
      to: '/complaints/queue',
      title: t('nav.complaintQueue'),
      desc: t('dashboard.cards.complaintQueueDesc'),
      icon: ClipboardList,
      iconStyle: 'bg-orange-50 text-orange-600 ring-1 ring-orange-200/70',
      roles: ['warden', 'admin'],
    },
    {
      to: '/outpass',
      title: t('dashboard.cards.outPassTitle'),
      desc: t('dashboard.cards.outPassDesc'),
      icon: KeyRound,
      iconStyle: 'bg-brand-primarySoft text-brand-primary ring-1 ring-brand-primary/20',
      roles: ['student'],
    },
    {
      to: '/outpass/register',
      title: t('dashboard.cards.outPassRegisterTitle'),
      desc: t('dashboard.cards.outPassRegisterDesc'),
      icon: FileSpreadsheet,
      iconStyle: 'bg-brand-primarySoft text-brand-primary ring-1 ring-brand-primary/20',
      roles: ['warden', 'admin'],
    },
    {
      to: '/notices',
      title: t('dashboard.cards.noticesTitle'),
      desc: t('dashboard.cards.noticesDesc'),
      icon: Megaphone,
      iconStyle: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/70',
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/mess',
      title: t('dashboard.cards.messMenuTitle'),
      desc: t('dashboard.cards.messMenuDesc'),
      icon: UtensilsCrossed,
      iconStyle: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70',
      roles: ['student'],
    },
    {
      to: '/mess/manage',
      title: t('dashboard.cards.manageMessTitle'),
      desc: t('dashboard.cards.manageMessDesc'),
      icon: UtensilsCrossed,
      iconStyle: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70',
      roles: ['staff', 'admin'],
    },
    {
      to: '/attendance',
      title: t('dashboard.cards.attendanceTitle'),
      desc: t('dashboard.cards.attendanceDesc'),
      icon: ShieldCheck,
      iconStyle: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
      roles: ['student', 'warden', 'admin'],
    },
    {
      to: '/fees',
      title: t('dashboard.cards.feesTitle'),
      desc: t('dashboard.cards.feesDesc'),
      icon: IndianRupee,
      iconStyle: 'bg-brand-accent/20 text-brand-accentText ring-1 ring-brand-accent/40',
      roles: ['student', 'warden', 'office', 'admin'],
    },
    {
      to: '/food',
      title: t('dashboard.cards.foodRescueTitle'),
      desc: t('dashboard.cards.foodRescueDesc'),
      icon: Utensils,
      iconStyle: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/vendors',
      title: t('dashboard.cards.vendorsTitle'),
      desc: t('dashboard.cards.vendorsDesc'),
      icon: Sparkles,
      iconStyle: 'bg-brand-accent/20 text-brand-accentText ring-1 ring-brand-accent/40',
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/freelancers',
      title: t('dashboard.cards.freelancersTitle'),
      desc: t('dashboard.cards.freelancersDesc'),
      icon: Briefcase,
      iconStyle: 'bg-info/15 text-info ring-1 ring-info/30',
      roles: ['student', 'warden', 'staff', 'admin'],
    },
    {
      to: '/admin/console',
      title: t('dashboard.cards.adminConsoleTitle'),
      desc: t('dashboard.cards.adminConsoleDesc'),
      icon: BarChart3,
      iconStyle: 'bg-brand-primarySoft text-brand-primary ring-1 ring-brand-primary/20',
      roles: ['admin'],
    },
    {
      to: '/admin/hostel',
      title: t('dashboard.cards.adminHostelTitle'),
      desc: t('dashboard.cards.adminHostelDesc'),
      icon: Building2,
      iconStyle: 'bg-brand-primarySoft text-brand-primary ring-1 ring-brand-primary/20',
      roles: ['admin'],
    },
    {
      to: '/admin/users',
      title: t('dashboard.cards.usersTitle'),
      desc: t('dashboard.cards.usersDesc'),
      icon: Users,
      iconStyle: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
      roles: ['admin'],
    },
  ].filter((c) => user && c.roles.includes(user.role));

  const isPendingAllocation = user?.role === 'student' && user?.allocationStatus === 'pending';

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-primaryDark via-brand-primary to-brand-primaryDark p-6 text-white shadow-elevated sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 left-1/3 h-40 w-40 rounded-full bg-brand-accent/20 blur-2xl" />

        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
              {t(`roles.${user?.role}`)}
            </span>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {t('dashboard.welcome', { name: user?.name || '' })}
            </h2>
            <p className="mt-1.5 text-sm text-brand-cream">
              {t('dashboard.roleInfo', { role: t(`roles.${user?.role}`) })}
              {user?.role === 'student' && user?.hostelBlock
                ? ` • ${t('dashboard.hostelBlockInfo', { block: user.hostelBlock })}${
                    user?.roomNumber ? ` (${t('hostel.roomNumber')} ${user.roomNumber})` : ''
                  }${user?.level ? ` • ${user.level}` : ''}`
                : ''}
              {user?.role === 'warden' && wardenToday?.scopePairs?.length > 0
                ? ` • ${wardenToday.scopePairs.map((p) => `${p.blockName} (${p.level})`).join(', ')}`
                : user?.role === 'warden' && user?.hostelBlocks?.length
                ? ` • ${t('dashboard.hostelBlocksInfo', { blocks: user.hostelBlocks.join(', ') })}`
                : ''}
            </p>
          </div>

          {user?.createdAt && (
            <div className="inline-flex items-center gap-2 self-start rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-sm sm:self-center">
              <Clock className="h-3.5 w-3.5 text-emerald-300" />
              <span>IST: {formatIST(new Date())}</span>
            </div>
          )}
        </div>
      </section>

      {/* Pending Hostel Allocation Notice for Unlinked Students */}
      {isPendingAllocation && (
        <section className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 shadow-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h3 className="text-sm font-bold">{t('hostel.pendingAllocationTitle')}</h3>
            <p className="mt-1 text-xs leading-relaxed text-amber-900">
              {t('hostel.pendingAllocationDesc')}
            </p>
            {user?.rollNumber && (
              <p className="mt-1.5 text-xs font-semibold text-amber-950">
                {t('hostel.rollNumber')}: {user.rollNumber}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Warden "Today" Live Dashboard */}
      {user?.role === 'warden' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold tracking-tight text-slate-900">
                {t('hostel.wardenTodayTitle')}
              </h3>
              <p className="text-xs text-slate-500">{t('hostel.wardenTodaySubtitle')}</p>
            </div>
            {wardenToday?.onLeaveStatus?.assignments?.length > 0 && (
              <button
                type="button"
                onClick={() => setLeaveTarget(wardenToday.onLeaveStatus.assignments[0])}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition ${
                  wardenToday.onLeaveStatus.isOnLeave
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <CalendarClock className="h-4 w-4" />
                <span>
                  {wardenToday.onLeaveStatus.isOnLeave
                    ? t('hostel.onLeaveActive')
                    : t('hostel.onDuty')}{' '}
                  — {t('hostel.manageLeave')}
                </span>
              </button>
            )}
          </div>

          {wardenLoading && !wardenToday ? (
            <div className="campus-card p-6 text-sm text-slate-500">{t('common.loading')}</div>
          ) : wardenToday ? (
            <div className="space-y-4">
              {/* Metrics Row */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="campus-card p-4">
                  <p className="text-xs font-semibold text-slate-500">{t('hostel.needingAction')}</p>
                  <p className="mt-1 text-2xl font-extrabold text-brand-primary">
                    {wardenToday.needingActionCount}
                  </p>
                </div>
                <div className="campus-card p-4">
                  <p className="text-xs font-semibold text-slate-500">{t('hostel.unacknowledged')}</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-600">
                    {wardenToday.unacknowledgedCount}
                  </p>
                </div>
                <div className="campus-card p-4">
                  <p className="text-xs font-semibold text-slate-500">{t('hostel.overdue')}</p>
                  <p className="mt-1 text-2xl font-extrabold text-rose-600">
                    {wardenToday.overdueCount}
                  </p>
                </div>
                <div className="campus-card p-4">
                  <p className="text-xs font-semibold text-slate-500">{t('hostel.stale')}</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-800">
                    {wardenToday.staleCount}
                  </p>
                </div>
              </div>

              {/* Scope & Leave Status Details */}
              {wardenToday.onLeaveStatus?.delegationsReceived?.length > 0 && (
                <div className="rounded-2xl border border-info/30 bg-info/10 px-4 py-3 text-xs font-medium text-info">
                  {t('hostel.delegatedToYou', {
                    names: wardenToday.onLeaveStatus.delegationsReceived
                      .map((d) => d.wardenId?.name || 'Warden')
                      .join(', '),
                  })}
                </div>
              )}

              {/* Top Complaints Needing Action */}
              <div className="campus-card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="text-sm font-bold text-brand-ink">{t('hostel.needingAction')}</h4>
                  <Link
                    to="/complaints/queue"
                    className="text-xs font-semibold text-brand-primary hover:underline"
                  >
                    {t('nav.complaintQueue')}
                  </Link>
                </div>

                {wardenToday.needingAction.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('hostel.emptyToday')}</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {wardenToday.needingAction.slice(0, 6).map((c) => (
                      <Link
                        key={c._id}
                        to={`/complaints/${c._id}`}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs transition hover:bg-slate-50"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                                c.status
                              )}`}
                            >
                              {t(`complaints.statuses.${c.status}`)}
                            </span>
                            {!c.acknowledgedAt && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                {t('hostel.unacknowledged')}
                              </span>
                            )}
                            {c.isOverdue && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                                {t('hostel.overdue')}
                              </span>
                            )}
                            {c.isStale && (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                                {t('complaints.staleBadge')}
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-slate-900">{c.title}</p>
                          <p className="text-slate-500">
                            {c.hostelBlock} • {t('complaints.roomNumber')} {c.roomNumber} •{' '}
                            {c.level || '-'} • {formatIST(c.createdAt)}
                          </p>
                        </div>
                        <span className="font-semibold text-brand-primary">{t('complaints.viewDetails')}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Out Pass Operations */}
              {wardenToday.outPassSummary && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="campus-card p-4">
                      <p className="text-xs font-semibold text-slate-500">
                        {t('outPass.pendingApprovals')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-amber-600">
                        {wardenToday.outPassSummary.pendingApprovalsCount}
                      </p>
                    </div>
                    <div className="campus-card p-4">
                      <p className="text-xs font-semibold text-slate-500">
                        {t('outPass.pendingExtensions')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-amber-700">
                        {wardenToday.outPassSummary.pendingExtensionsCount}
                      </p>
                    </div>
                    <div className="campus-card p-4">
                      <p className="text-xs font-semibold text-slate-500">
                        {t('outPass.currentlyOut')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-info">
                        {wardenToday.outPassSummary.currentlyOutCount}
                      </p>
                    </div>
                    <div className="campus-card p-4">
                      <p className="text-xs font-semibold text-slate-500">
                        {t('outPass.overdueReturns')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-rose-600">
                        {wardenToday.outPassSummary.overdueReturnsCount}
                      </p>
                    </div>
                    <div className="campus-card p-4">
                      <p className="text-xs font-semibold text-slate-500">
                        {t('outPass.lateReturnsToday')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-slate-800">
                        {wardenToday.outPassSummary.lateReturnsTodayCount}
                      </p>
                    </div>
                  </div>

                  {/* Attendance & Unpaid Breakage Cards (Sub-Phase H4) */}
                  {wardenToday.attendanceSummary && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Link to="/attendance" className="campus-card p-4 transition hover:border-brand-primary/35">
                        <p className="text-xs font-semibold text-slate-500">
                          {t('attendance.dashboardPresent')}
                        </p>
                        <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                          {wardenToday.attendanceSummary.presentCount}
                        </p>
                      </Link>
                      <Link to="/attendance" className="campus-card p-4 transition hover:border-brand-primary/35">
                        <p className="text-xs font-semibold text-slate-500">
                          {t('attendance.dashboardOutpass')}
                        </p>
                        <p className="mt-1 text-2xl font-extrabold text-info">
                          {wardenToday.attendanceSummary.onOutpassCount}
                        </p>
                      </Link>
                      <Link to="/attendance" className="campus-card p-4 transition hover:border-brand-primary/35">
                        <p className="text-xs font-semibold text-slate-500">
                          {t('attendance.dashboardAbsent')}
                        </p>
                        <p className="mt-1 text-2xl font-extrabold text-rose-600">
                          {wardenToday.attendanceSummary.absentCount}
                        </p>
                      </Link>
                      <Link to="/fees" className="campus-card p-4 transition hover:border-brand-primary/35">
                        <p className="text-xs font-semibold text-slate-500">
                          {t('fees.unpaidBreakageDashboard')}
                        </p>
                        <p className="mt-1 text-2xl font-extrabold text-amber-700">
                          {wardenToday.unpaidBreakageCount ?? 0}
                        </p>
                      </Link>
                    </div>
                  )}

                  {(wardenToday.outPassSummary.pendingApprovals.length > 0 ||
                    wardenToday.outPassSummary.pendingExtensions.length > 0) && (
                    <div className="campus-card p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-brand-ink">
                          {t('outPass.pendingApprovals')} & {t('outPass.pendingExtensions')}
                        </h4>
                        <Link
                          to="/outpass/register"
                          className="text-xs font-semibold text-brand-primary hover:underline"
                        >
                          {t('nav.outPassRegister')}
                        </Link>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {[
                          ...wardenToday.outPassSummary.pendingApprovals,
                          ...wardenToday.outPassSummary.pendingExtensions,
                        ].map((p) => (
                          <div
                            key={p._id}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                          >
                            <div>
                              <p className="font-bold text-slate-900">
                                {p.studentId?.name || p.rollNumber} ({p.rollNumber}) •{' '}
                                {p.hostelBlock} ({p.level})
                              </p>
                              <p className="text-slate-500">
                                {p.hasPendingExtension
                                  ? t('outPass.pendingExtensions')
                                  : p.reasonCategory}{' '}
                                • {formatIST(p.effectiveStart)} → {formatIST(p.effectiveEnd)}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleOutPassDecision(p._id, 'approve')}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>{t('outPass.approve')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOutPassDecision(p._id, 'reject')}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>{t('outPass.reject')}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </section>
      )}

      {/* Important & Urgent Notices Banner */}
      {!isPendingAllocation && noticeHighlights.banners?.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Megaphone className="h-4 w-4 text-rose-600" />
              <span>{t('notices.importantBanner')}</span>
            </h3>
            <Link to="/notices" className="text-xs font-semibold text-brand-primary hover:underline">
              {t('notices.inboxTab')}
            </Link>
          </div>
          <div className="space-y-2">
            {noticeHighlights.banners.map((n) => (
              <Link
                key={n._id}
                to="/notices"
                className={`block rounded-2xl border p-4 transition hover:shadow-sm ${
                  n.priority === 'urgent' || n.type === 'urgent'
                    ? 'border-rose-300 bg-rose-50 text-rose-950'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    {i18n.language === 'ta' && n.titleTa ? n.titleTa : n.title}
                  </p>
                  <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-bold uppercase">
                    {t(`notices.priorities.${n.priority}`)}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs opacity-90">
                  {i18n.language === 'ta' && n.bodyTa ? n.bodyTa : n.body}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Holiday & Events Strip */}
      {!isPendingAllocation && noticeHighlights.upcomingEvents?.length > 0 && (
        <section className="campus-card p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
              <Calendar className="h-4 w-4 text-brand-primary" />
              <span>{t('notices.holidaysEventsStrip')}</span>
            </h3>
            <Link to="/notices" className="text-xs font-semibold text-brand-primary hover:underline">
              {t('notices.title')}
            </Link>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {noticeHighlights.upcomingEvents.map((ev) => (
              <Link
                key={ev._id}
                to="/notices"
                className="rounded-xl border border-info/25 bg-info/10 px-3.5 py-2 text-xs transition hover:bg-info/15"
              >
                <p className="font-bold text-brand-ink">
                  {i18n.language === 'ta' && ev.titleTa ? ev.titleTa : ev.title}
                </p>
                {ev.startsOn && (
                  <p className="text-[11px] text-info">
                    {formatIST(ev.startsOn)}
                    {ev.endsOn ? ` → ${formatIST(ev.endsOn)}` : ''}
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Student Today's Menu Widget */}
      {user?.role === 'student' && !isPendingAllocation && (
        <section className="campus-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UtensilsCrossed className="h-4 w-4 text-amber-600" />
              <h3 className="text-base font-bold text-brand-ink">
                {t('mess.todaysMenuWidget')}
                {studentMessData?.mess?.name ? ` — ${studentMessData.mess.name}` : ''}
              </h3>
              {studentMessData?.todayMenu?.changes?.length > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  {t('mess.menuChangedBadge')}
                </span>
              )}
            </div>
            <Link to="/mess" className="text-xs font-semibold text-brand-primary hover:underline">
              {t('mess.weekTab')} →
            </Link>
          </div>

          {messLoading ? (
            <p className="text-xs text-slate-500">{t('common.loading')}</p>
          ) : !studentMessData?.mess ? (
            <p className="text-xs text-slate-500">{t('mess.noMessAssigned')}</p>
          ) : !studentMessData?.todayMenu ? (
            <p className="text-xs text-slate-500">{t('mess.notPublished')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {['breakfast', 'lunch', 'snacks', 'dinner'].map((meal) => {
                const items = studentMessData.todayMenu.meals?.[meal] || [];
                return (
                  <div
                    key={meal}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5"
                  >
                    <p className="text-xs font-bold text-slate-800">{t(`mess.meals.${meal}`)}</p>
                    {items.length === 0 ? (
                      <p className="text-xs text-slate-400">-</p>
                    ) : (
                      <ul className="space-y-1 text-xs text-slate-600">
                        {items.map((item, idx) => (
                          <li key={`${item.itemName}-${idx}`} className="truncate">
                            • {i18n.language === 'ta' && item.itemNameTa ? item.itemNameTa : item.itemName}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Active Module Cards */}
      <section className="space-y-4">
        <h3 className="text-base font-bold tracking-tight text-slate-800">
          {t('dashboard.activeModules')}
        </h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.to}
                to={card.to}
                className="campus-card-interactive group flex flex-col justify-between p-5"
              >
                <div>
                  <div
                    className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl transition group-hover:scale-105 ${card.iconStyle}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900">{card.title}</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.desc}</p>
                </div>
                <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary">
                  <span>Open</span>
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {leaveTarget && (
        <WardenLeaveModal
          assignment={leaveTarget}
          eligibleDelegates={wardenToday?.onLeaveStatus?.eligibleDelegates || []}
          onClose={() => setLeaveTarget(null)}
          onSaved={loadWardenToday}
        />
      )}
    </div>
  );
}
