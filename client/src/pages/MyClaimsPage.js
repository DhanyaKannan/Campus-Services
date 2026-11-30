import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, MapPin, Phone } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatCountdown, formatIST } from '../utils/date';

export default function MyClaimsPage() {
  const { t } = useTranslation();

  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const fetchClaims = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/food-claims/my', { params: { limit: 30 } });
      setClaims(res.data?.data?.claims || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClaims();
  }, [fetchClaims]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  function badgeClass(status) {
    switch (status) {
      case 'picked_up':
        return 'bg-emerald-50 text-emerald-700';
      case 'expired_unpicked':
        return 'bg-amber-100 text-amber-800';
      case 'cancelled':
        return 'bg-rose-50 text-rose-700';
      default:
        return 'bg-brand-50 text-brand-700';
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('food.myClaimsTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('food.myClaimsSubtitle')}</p>
        </div>
        <Link
          to="/food"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          {t('nav.foodRescue')}
        </Link>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchClaims} />
      ) : claims.length === 0 ? (
        <EmptyState message={t('food.emptyClaims')} />
      ) : (
        <div className="space-y-3">
          {claims.map((c) => {
            const post = c.foodPostId;
            const countdown = c.status === 'claimed' ? formatCountdown(c.claimExpiresAt, nowMs) : null;

            return (
              <div
                key={c._id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass(c.status)}`}>
                      {t(`food.claimStatuses.${c.status}`)}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {c.portions} portion(s)
                    </span>
                    {c.status === 'claimed' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        <Clock className="h-3.5 w-3.5" />
                        {countdown ? `${t('food.claimExpiresIn')}: ${countdown}` : t('food.expired')}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{post?.title || 'Food Post'}</h3>
                  {post && (
                    <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {post.pickupLocation}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {post.contactPhone}
                      </span>
                      <span>
                        {t('food.safeUntil')}: {formatIST(post.safeUntil)}
                      </span>
                    </div>
                  )}
                </div>

                {c.status === 'claimed' && (
                  <div className="shrink-0 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-center">
                    <p className="text-[11px] font-semibold uppercase text-brand-700">
                      {t('food.pickupCodeLabel')}
                    </p>
                    <p className="font-mono text-2xl font-extrabold tracking-widest text-brand-900">
                      {c.pickupCode}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
