import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, ExternalLink, MessageSquare, Phone, Search, ShieldBan } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import CopyPhoneButton from '../components/CopyPhoneButton';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const CATEGORIES = [
  'Web/App Development',
  'Graphic Design',
  'Video Editing',
  'Photography',
  'Academic Tutoring',
  'Event Hosting/Anchoring',
  'Other',
];

export default function FreelancersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [freelancers, setFreelancers] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [requestTarget, setRequestTarget] = useState(null);
  const [requestMsg, setRequestMsg] = useState('');
  const [sending, setSending] = useState(false);

  const fetchFreelancers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 12 };
      if (search.trim()) params.search = search.trim();
      if (category) params.category = category;
      if (availableOnly) params.available = 'true';
      if (isAdmin) params.includeSuspended = 'true';

      const res = await api.get('/freelancers', { params });
      setFreelancers(res.data?.data?.freelancers || []);
      setMeta(res.data?.meta || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, category, availableOnly, isAdmin, page]);

  useEffect(() => {
    const timer = setTimeout(fetchFreelancers, 250);
    return () => clearTimeout(timer);
  }, [fetchFreelancers]);

  async function handleSendRequest(e) {
    e.preventDefault();
    if (!requestTarget || requestMsg.trim().length < 5) return;
    setSending(true);
    try {
      await api.post(`/freelancers/${requestTarget._id}/contact-requests`, {
        message: requestMsg.trim(),
      });
      showToast(t('freelancers.requestSent'), 'success');
      setRequestTarget(null);
      setRequestMsg('');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleVerify(f) {
    try {
      await api.patch(`/freelancers/${f._id}/verify`, { isVerified: !f.isVerified });
      fetchFreelancers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleSuspend(f) {
    try {
      await api.patch(`/freelancers/${f._id}/suspend`, {
        isSuspended: !f.isSuspended,
        reason: f.isSuspended ? '' : 'Policy review',
      });
      fetchFreelancers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('freelancers.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('freelancers.subtitle')}</p>
        </div>

        {user?.role === 'student' && (
          <Link
            to="/freelancers/me"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark"
          >
            {t('nav.myFreelancerProfile')}
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('freelancers.searchPlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('freelancers.category')}: {t('app.all')}
          </option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => {
              setAvailableOnly(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
          />
          <span>{t('freelancers.availableOnly')}</span>
        </label>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchFreelancers} />
      ) : freelancers.length === 0 ? (
        <EmptyState
          message={
            search.trim() || category || availableOnly
              ? t('freelancers.emptyFiltered')
              : t('freelancers.empty')
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {freelancers.map((f) => {
            const isSelf = String(f.studentId?._id || f.studentId) === String(user?._id);

            return (
              <div
                key={f._id}
                className="campus-card-interactive relative flex flex-col justify-between overflow-hidden p-5"
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-primary to-brand-accent" />
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-lg bg-brand-primarySoft px-2.5 py-1 text-xs font-semibold text-brand-primaryDark">
                      {f.category}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {f.isSuspended && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                          <ShieldBan className="h-3.5 w-3.5" />
                          {t('freelancers.suspendedBadge')}
                        </span>
                      )}
                      {f.isVerified && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          <BadgeCheck className="h-3.5 w-3.5" />
                          {t('workers.verifiedBadge')}
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-3 text-lg font-bold text-slate-900">{f.headline}</h3>
                  <p className="text-sm font-medium text-slate-700">
                    {f.studentId?.name || ''}
                    {f.studentId?.hostelBlock ? ` • ${f.studentId.hostelBlock}` : ''}
                  </p>

                  {f.skills?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {f.skills.map((sk) => (
                        <span key={sk} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {sk}
                        </span>
                      ))}
                    </div>
                  )}

                  {(f.pricingModel || f.rateNotes) && (
                    <p className="mt-2 text-xs text-slate-600">
                      {[f.pricingModel, f.rateNotes].filter(Boolean).join(' — ')}
                    </p>
                  )}

                  {f.portfolioUrls?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {f.portfolioUrls.map((url, idx) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Portfolio {idx + 1}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {f.phone ? (
                      <>
                        <a
                          href={`tel:${f.phone.replace(/\s+/g, '')}`}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Phone className="h-4 w-4" />
                          <span>{f.phone}</span>
                        </a>
                        <CopyPhoneButton phone={f.phone} className="min-h-[44px]" />
                      </>
                    ) : (
                      <span className="text-xs text-slate-500">{t('freelancers.phoneHidden')}</span>
                    )}

                    {!isSelf && !f.isSuspended && (
                      <button
                        type="button"
                        onClick={() => {
                          setRequestTarget(f);
                          setRequestMsg('');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-xs font-semibold text-white hover:bg-brand-primaryDark"
                      >
                        <MessageSquare className="h-4 w-4" />
                        <span>{t('freelancers.sendRequest')}</span>
                      </button>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleVerify(f)}
                        className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {f.isVerified ? t('workers.unverify') : t('workers.verify')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSuspend(f)}
                        className="min-h-[44px] rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        {f.isSuspended ? t('freelancers.unsuspend') : t('freelancers.suspend')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {requestTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('freelancers.sendRequest')}</h3>
            <p className="mt-1 text-sm text-slate-600">{requestTarget.headline}</p>

            <form onSubmit={handleSendRequest} className="mt-4 space-y-4">
              <textarea
                rows={4}
                required
                minLength={5}
                value={requestMsg}
                onChange={(e) => setRequestMsg(e.target.value)}
                placeholder={t('freelancers.requestMessage')}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={sending || requestMsg.trim().length < 5}
                  className="min-h-[44px] rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark disabled:opacity-60"
                >
                  {t('freelancers.sendRequest')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
