import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Save, X } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

const CATEGORIES = [
  'Web/App Development',
  'Graphic Design',
  'Video Editing',
  'Photography',
  'Academic Tutoring',
  'Event Hosting/Anchoring',
  'Other',
];

export default function MyFreelancerProfilePage() {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    headline: '',
    category: 'Web/App Development',
    skillsText: '',
    portfolioUrlsText: '',
    pricingModel: '',
    rateNotes: '',
    isAvailable: true,
    showPhone: false,
  });
  const [profileMeta, setProfileMeta] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [profRes, reqRes] = await Promise.all([
        api.get('/freelancers/me'),
        api.get('/freelancers/me/requests'),
      ]);
      const p = profRes.data?.data?.profile;
      setProfileMeta(p);
      if (p) {
        setForm({
          headline: p.headline || '',
          category: p.category || 'Web/App Development',
          skillsText: (p.skills || []).join(', '),
          portfolioUrlsText: (p.portfolioUrls || []).join(', '),
          pricingModel: p.pricingModel || '',
          rateNotes: p.rateNotes || '',
          isAvailable: Boolean(p.isAvailable),
          showPhone: Boolean(p.showPhone),
        });
      }
      setRequests(reqRes.data?.data?.requests || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        headline: form.headline.trim(),
        category: form.category,
        skills: form.skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        portfolioUrls: form.portfolioUrlsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        pricingModel: form.pricingModel.trim(),
        rateNotes: form.rateNotes.trim(),
        isAvailable: Boolean(form.isAvailable),
        showPhone: Boolean(form.showPhone),
      };

      await api.put('/freelancers/me', payload);
      showToast(t('freelancers.saved'), 'success');
      fetchData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestDecision(requestId, status) {
    try {
      await api.patch(`/freelancers/me/requests/${requestId}`, { status });
      fetchData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={fetchData} />;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('freelancers.myProfileTitle')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('freelancers.myProfileSubtitle')}</p>
      </div>

      {profileMeta && (
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              profileMeta.isVerified
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {profileMeta.isVerified ? t('workers.verifiedBadge') : t('workers.pendingBadge')}
          </span>
          {profileMeta.isSuspended && (
            <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
              {t('freelancers.suspendedBadge')}: {profileMeta.suspendedReason}
            </span>
          )}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
      >
        <div>
          <label className="block text-sm font-medium text-slate-700">
            {t('freelancers.headline')}
          </label>
          <input
            type="text"
            required
            value={form.headline}
            onChange={(e) => setForm({ ...form, headline: e.target.value })}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t('freelancers.category')}
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t('freelancers.pricingModel')}
            </label>
            <input
              type="text"
              value={form.pricingModel}
              onChange={(e) => setForm({ ...form, pricingModel: e.target.value })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            {t('freelancers.skills')}
          </label>
          <input
            type="text"
            value={form.skillsText}
            onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            {t('freelancers.portfolioUrls')}
          </label>
          <input
            type="text"
            value={form.portfolioUrlsText}
            onChange={(e) => setForm({ ...form, portfolioUrlsText: e.target.value })}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            {t('freelancers.rateNotes')}
          </label>
          <input
            type="text"
            value={form.rateNotes}
            onChange={(e) => setForm({ ...form, rateNotes: e.target.value })}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
          />
        </div>

        <div className="space-y-2">
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isAvailable}
              onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
            />
            <span>{t('freelancers.isAvailable')}</span>
          </label>

          <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.showPhone}
              onChange={(e) => setForm({ ...form, showPhone: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
            />
            <span>{t('freelancers.showPhone')}</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-semibold text-white hover:bg-brand-primaryDark disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          <span>{t('app.save')}</span>
        </button>
      </form>

      {/* Incoming Contact Requests */}
      <section className="space-y-4">
        <h3 className="text-lg font-bold text-slate-900">{t('freelancers.incomingRequests')}</h3>
        {requests.length === 0 ? (
          <EmptyState message={t('freelancers.emptyRequests')} />
        ) : (
          <div className="space-y-3">
            {requests.map((req) => (
              <div
                key={req._id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{req.fromUser?.name || ''}</span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      {req.fromUser?.email || ''}
                    </span>
                    <span className="rounded-full bg-brand-primarySoft px-2.5 py-0.5 text-xs font-semibold text-brand-primaryDark">
                      {t(`freelancers.requestStatuses.${req.status}`)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{req.message}</p>
                  <p className="text-xs text-slate-500">{formatIST(req.createdAt)}</p>
                </div>

                {req.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleRequestDecision(req._id, 'accepted')}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-4 w-4" />
                      <span>{t('freelancers.accept')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestDecision(req._id, 'declined')}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <X className="h-4 w-4" />
                      <span>{t('freelancers.decline')}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
