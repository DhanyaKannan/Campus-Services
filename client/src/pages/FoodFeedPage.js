import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Clock, MapPin, Phone, Plus, ShieldAlert, Utensils } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import CopyPhoneButton from '../components/CopyPhoneButton';
import Pagination from '../components/Pagination';
import PrivatePhoto from '../components/PrivatePhoto';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatCountdown, formatIST } from '../utils/date';

const DIETARY_TYPES = ['veg', 'non_veg', 'vegan', 'mixed'];
const SOURCES = ['mess', 'canteen', 'event'];

export default function FoodFeedPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [posts, setPosts] = useState([]);
  const [dietaryFilter, setDietaryFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const [claimPost, setClaimPost] = useState(null);
  const [portions, setPortions] = useState(1);
  const [acknowledged, setAcknowledged] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [createdClaim, setCreatedClaim] = useState(null);

  const [takedownPost, setTakedownPost] = useState(null);
  const [takedownReason, setTakedownReason] = useState('');
  const [takingDown, setTakingDown] = useState(false);

  const canPost = user && ['warden', 'staff', 'admin'].includes(user.role);
  const canClaimRole = user && ['student', 'staff', 'warden'].includes(user.role);
  const isAdmin = user?.role === 'admin';

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 12 };
      if (dietaryFilter) params.dietaryType = dietaryFilter;
      if (sourceFilter) params.source = sourceFilter;
      const res = await api.get('/food-posts', { params });
      setPosts(res.data?.data?.posts || []);
      setMeta(res.data?.meta || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [dietaryFilter, sourceFilter, page]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  function openClaimModal(post) {
    setClaimPost(post);
    setPortions(1);
    setAcknowledged(false);
    setCreatedClaim(null);
  }

  async function handleClaimSubmit(e) {
    e.preventDefault();
    if (!claimPost || !acknowledged) return;
    setClaiming(true);
    try {
      const res = await api.post(`/food-posts/${claimPost._id}/claim`, {
        portions: Number(portions),
        acknowledgedDisclaimer: true,
      });
      setCreatedClaim(res.data?.data?.claim);
      showToast(t('food.pickupCodeLabel'), 'success');
      fetchPosts();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setClaiming(false);
    }
  }

  async function handleTakedownSubmit(e) {
    e.preventDefault();
    if (!takedownPost || takedownReason.trim().length < 3) return;
    setTakingDown(true);
    try {
      await api.post(`/food-posts/${takedownPost._id}/takedown`, {
        reason: takedownReason.trim(),
      });
      showToast(t('food.takedownSuccess'), 'success');
      setTakedownPost(null);
      setTakedownReason('');
      fetchPosts();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setTakingDown(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('food.feedTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('food.feedSubtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canClaimRole && (
            <Link
              to="/food/my-claims"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              {t('nav.myFoodClaims')}
            </Link>
          )}
          {canPost && (
            <Link
              to="/food/new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark"
            >
              <Plus className="h-4 w-4" />
              <span>{t('nav.postFood')}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Safety Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <p>{t('food.safetyNotice')}</p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <select
          value={dietaryFilter}
          onChange={(e) => {
            setDietaryFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('food.dietary')}: {t('app.all')}
          </option>
          {DIETARY_TYPES.map((d) => (
            <option key={d} value={d}>
              {t(`food.dietaryTypes.${d}`)}
            </option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => {
            setSourceFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('food.source')}: {t('app.all')}
          </option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {t(`food.sources.${s}`)}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchPosts} />
      ) : posts.length === 0 ? (
        <EmptyState
          message={dietaryFilter || sourceFilter ? t('food.emptyFeedFiltered') : t('food.emptyFeed')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {posts.map((post) => {
            const countdown = formatCountdown(post.safeUntil, nowMs);
            const pct = Math.max(
              0,
              Math.min(100, Math.round((post.remainingPortions / post.totalPortions) * 100))
            );
            const isOwnPost = String(post.postedBy?._id || post.postedBy) === String(user?._id);

            return (
              <div
                key={post._id}
                className="campus-card-interactive relative flex flex-col justify-between overflow-hidden p-5"
              >
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-teal-500 to-emerald-500" />
                <div className="space-y-3">
                  {post.photoFileId && (
                    <PrivatePhoto
                      fileId={post.photoFileId}
                      alt={post.title}
                      className="h-44 w-full rounded-xl border border-slate-200 object-cover"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-lg bg-brand-primarySoft px-2.5 py-0.5 text-xs font-semibold text-brand-primaryDark">
                        {t(`food.sources.${post.source}`)}
                      </span>
                      <span className="rounded-lg bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {t(`food.dietaryTypes.${post.dietaryType}`)}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        countdown ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {countdown || t('food.expired')}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-slate-900">{post.title}</h3>
                  <p className="text-sm text-slate-600">{post.itemsDescription}</p>

                  {/* Available Portions Progress Bar */}
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
                      <span>
                        {t('food.portionsAvailable', {
                          remaining: post.remainingPortions,
                          total: post.totalPortions,
                        })}
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600">
                    <p>
                      <span className="font-semibold text-slate-800">{t('food.cookedAt')}:</span>{' '}
                      {formatIST(post.cookedAt)}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-800">{t('food.safeUntil')}:</span>{' '}
                      {formatIST(post.safeUntil)}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      <span>{post.pickupLocation}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      <a
                        href={`tel:${post.contactPhone.replace(/\s+/g, '')}`}
                        className="font-semibold text-brand-primary hover:underline"
                      >
                        {post.contactPhone}
                      </a>
                      <CopyPhoneButton phone={post.contactPhone} className="min-h-[30px] px-2 py-0.5" />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  {canClaimRole && !isOwnPost && countdown && post.remainingPortions > 0 && (
                    <button
                      type="button"
                      onClick={() => openClaimModal(post)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 text-sm font-bold text-brand-accentText hover:brightness-95"
                    >
                      <Utensils className="h-4 w-4" />
                      <span>{t('food.claimButton')}</span>
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setTakedownPost(post);
                        setTakedownReason('');
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <ShieldAlert className="h-4 w-4" />
                      <span>{t('food.takedown')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {/* Claim Modal */}
      {claimPost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{claimPost.title}</h3>

            {createdClaim ? (
              <div className="mt-4 space-y-4 text-center">
                <p className="text-sm text-slate-600">{t('food.claimSuccessNote')}</p>
                <div className="rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    {t('food.pickupCodeLabel')}
                  </p>
                  <p className="mt-1 font-mono text-3xl font-extrabold tracking-widest text-emerald-900">
                    {createdClaim.pickupCode}
                  </p>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setClaimPost(null)}
                    className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                  >
                    {t('app.cancel')}
                  </button>
                  <Link
                    to="/food/my-claims"
                    className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white"
                  >
                    {t('nav.myFoodClaims')}
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleClaimSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('food.portionsLabel')}
                  </label>
                  <select
                    value={portions}
                    onChange={(e) => setPortions(Number(e.target.value))}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {Array.from(
                      { length: Math.min(5, claimPost.remainingPortions) },
                      (_, i) => i + 1
                    ).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
                  />
                  <span>{t('food.disclaimerText')}</span>
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setClaimPost(null)}
                    className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                  >
                    {t('app.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={claiming || !acknowledged}
                    className="min-h-[44px] rounded-xl bg-brand-accent px-4 text-sm font-bold text-brand-accentText hover:brightness-95 disabled:opacity-60"
                  >
                    {claiming ? t('food.claiming') : t('food.confirmClaim')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Admin Takedown Modal */}
      {takedownPost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('food.takedown')}</h3>
            <p className="mt-1 text-sm text-slate-600">{takedownPost.title}</p>

            <form onSubmit={handleTakedownSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('food.takedownReason')}
                </label>
                <textarea
                  rows={3}
                  value={takedownReason}
                  onChange={(e) => setTakedownReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTakedownPost(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={takingDown || takedownReason.trim().length < 3}
                  className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {t('food.takedown')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
