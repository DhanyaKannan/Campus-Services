import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

export default function ManageFoodPostsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [posts, setPosts] = useState([]);
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [claims, setClaims] = useState([]);
  const [codeInputs, setCodeInputs] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = user?.role === 'admin' ? { includeExpired: 'true', limit: 30 } : { mine: 'true', limit: 30 };
      const res = await api.get('/food-posts', { params });
      setPosts(res.data?.data?.posts || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  async function loadClaims(postId) {
    setSelectedPostId(postId);
    try {
      const res = await api.get(`/food-posts/${postId}/claims`);
      setClaims(res.data?.data?.claims || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleVerify(claimId) {
    const code = (codeInputs[claimId] || '').trim().toUpperCase();
    if (code.length !== 6) {
      showToast('Enter a 6-character pickup code', 'error');
      return;
    }

    try {
      await api.post(`/food-claims/${claimId}/verify-pickup`, { pickupCode: code });
      showToast(t('food.pickupVerified'), 'success');
      if (selectedPostId) loadClaims(selectedPostId);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('food.manageTitle')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('food.manageSubtitle')}</p>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchPosts} />
      ) : posts.length === 0 ? (
        <EmptyState message={t('food.emptyManage')} />
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <div key={post._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {t(`food.postStatuses.${post.status}`)}
                    </span>
                    <span className="text-xs text-slate-500">
                      {t('food.safeUntil')}: {formatIST(post.safeUntil)}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900">{post.title}</h3>
                  <p className="text-xs text-slate-600">
                    {t('food.portionsAvailable', {
                      remaining: post.remainingPortions,
                      total: post.totalPortions,
                    })}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => loadClaims(post._id)}
                  className="min-h-[44px] rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-4 text-xs font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
                >
                  {t('food.viewClaims')}
                </button>
              </div>

              {selectedPostId === post._id && (
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                  {claims.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('app.noResults')}</p>
                  ) : (
                    claims.map((cl) => (
                      <div
                        key={cl._id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"
                      >
                        <div className="text-xs">
                          <p className="font-bold text-slate-900">
                            {cl.claimedBy?.name || 'Claimant'} ({cl.portions} portion(s))
                          </p>
                          <p className="text-slate-600">
                            {t(`food.claimStatuses.${cl.status}`)} • {formatIST(cl.claimExpiresAt)}
                          </p>
                        </div>

                        {cl.status === 'claimed' && !cl.pickupLocked && (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={6}
                              value={codeInputs[cl._id] || ''}
                              onChange={(e) =>
                                setCodeInputs({ ...codeInputs, [cl._id]: e.target.value.toUpperCase() })
                              }
                              placeholder={t('food.enterPickupCode')}
                              className="min-h-[44px] w-36 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm uppercase"
                            />
                            <button
                              type="button"
                              onClick={() => handleVerify(cl._id)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{t('food.verifyPickup')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
