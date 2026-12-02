import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Star, Utensils } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'];

function dietBadgeClass(diet) {
  switch (diet) {
    case 'non_veg':
      return 'bg-rose-100 text-rose-800';
    case 'egg':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-emerald-100 text-emerald-800';
  }
}

export default function MessMenuPage() {
  const { t, i18n } = useTranslation();
  const { user, updateProfile } = useAuth();
  const { showToast } = useToast();

  const isPendingAllocation = user?.role === 'student' && user?.allocationStatus === 'pending';

  const [data, setData] = useState(null);
  const [view, setView] = useState('today'); // today | tomorrow | week
  const [loading, setLoading] = useState(!isPendingAllocation);
  const [error, setError] = useState('');

  const [rateTarget, setRateTarget] = useState(null); // { menuId, meal }
  const [ratingVal, setRatingVal] = useState('good');
  const [ratingComment, setRatingComment] = useState('');
  const [saving, setSaving] = useState(false);

  const loadMenus = useCallback(async () => {
    if (isPendingAllocation) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/mess/student/menus');
      setData(res.data?.data || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isPendingAllocation]);

  useEffect(() => {
    loadMenus();
  }, [loadMenus]);

  async function handleDietChange(nextPref) {
    try {
      await updateProfile({
        name: user.name,
        phone: user.phone || '',
        dietPreference: nextPref,
      });
      setData((prev) => (prev ? { ...prev, dietPreference: nextPref } : prev));
      showToast(t('mess.dietSaved'), 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleRateSubmit(e) {
    e.preventDefault();
    if (!rateTarget) return;
    setSaving(true);
    try {
      await api.post(`/mess/menus/${rateTarget.menuId}/rate`, {
        meal: rateTarget.meal,
        rating: ratingVal,
        comment: ratingComment.trim(),
      });
      showToast(t('mess.ratingSaved'), 'success');
      setRateTarget(null);
      setRatingComment('');
      loadMenus();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (isPendingAllocation) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">{t('mess.title')}</h2>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
          <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
          <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
        </div>
      </div>
    );
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadMenus} />;

  const isTamil = i18n.language === 'ta';
  const dietPref = data?.dietPreference || user?.dietPreference || '';
  const myRatingsMap = new Map(
    (data?.myRatings || []).map((r) => [`${r.menuId}:${r.meal}`, r])
  );

  function renderMenuCard(menu, allowRating = false) {
    if (!menu) {
      return <EmptyState message={t('mess.notPublished')} />;
    }

    const latestChange =
      menu.changes?.length > 0 ? menu.changes[menu.changes.length - 1] : null;

    return (
      <div className="campus-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">{menu.date}</h3>
            {menu.changes?.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                {t('mess.menuChangedBadge')}
              </span>
            )}
          </div>
          <span className="text-xs text-slate-500">
            {t('mess.updatedAt', { time: formatIST(menu.updatedAt || menu.publishedAt) })}
          </span>
        </div>

        {latestChange && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{t('mess.menuChangedBanner', { reason: latestChange.reason })}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {MEALS.map((meal) => {
            const items = menu.meals?.[meal] || [];
            const existingRating = myRatingsMap.get(`${menu._id}:${meal}`);
            return (
              <div
                key={meal}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">{t(`mess.meals.${meal}`)}</h4>
                  {allowRating && (
                    existingRating ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        {t('mess.ratedLabel', {
                          rating: t(`mess.ratings.${existingRating.rating}`),
                        })}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setRateTarget({ menuId: menu._id, meal });
                          setRatingVal('good');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-brand-primary/25 bg-white px-2.5 py-1 text-xs font-semibold text-brand-primary hover:bg-brand-primarySoft"
                      >
                        <Star className="h-3.5 w-3.5" />
                        <span>{t('mess.rateMeal')}</span>
                      </button>
                    )
                  )}
                </div>

                {items.length === 0 ? (
                  <p className="text-xs text-slate-400">-</p>
                ) : (
                  <ul className="space-y-1.5">
                    {items.map((item, idx) => {
                      const matchesPref =
                        dietPref &&
                        ((dietPref === 'veg' && item.diet === 'veg') ||
                          (dietPref === 'non_veg' && item.diet !== 'veg'));
                      return (
                        <li
                          key={`${item.itemName}-${idx}`}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                            matchesPref
                              ? 'border border-brand-primary/25 bg-brand-primarySoft/70 font-semibold text-brand-ink'
                              : 'bg-white text-slate-700'
                          }`}
                        >
                          <span>{isTamil && item.itemNameTa ? item.itemNameTa : item.itemName}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${dietBadgeClass(
                              item.diet
                            )}`}
                          >
                            {t(`mess.diets.${item.diet}`)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            {t('mess.title')}
            {data?.mess?.name ? ` — ${data.mess.name}` : ''}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{t('mess.subtitle')}</p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">{t('mess.dietPreferenceLabel')}:</span>
          <select
            value={dietPref}
            onChange={(e) => handleDietChange(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
          >
            <option value="">{t('mess.dietAll')}</option>
            <option value="veg">{t('mess.dietVeg')}</option>
            <option value="non_veg">{t('mess.dietNonVeg')}</option>
          </select>
        </div>
      </div>

      {!data?.mess ? (
        <EmptyState message={t('mess.noMessAssigned')} />
      ) : (
        <>
          <div className="campus-card flex flex-wrap gap-2 p-2">
            {[
              { id: 'today', label: `${t('mess.todayTab')} (${data.todayDate})` },
              { id: 'tomorrow', label: `${t('mess.tomorrowTab')} (${data.tomorrowDate})` },
              { id: 'week', label: t('mess.weekTab') },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-semibold ${
                  view === item.id
                    ? 'bg-brand-primary text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Utensils className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {view === 'today' && renderMenuCard(data.todayMenu, true)}
          {view === 'tomorrow' && renderMenuCard(data.tomorrowMenu, false)}
          {view === 'week' && (
            <div className="space-y-4">
              {data.weekMenus?.length === 0 ? (
                <EmptyState message={t('mess.notPublished')} />
              ) : (
                data.weekMenus.map((m) => (
                  <div key={m._id}>{renderMenuCard(m, m.date === data.todayDate)}</div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Meal Rating Modal */}
      {rateTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {t('mess.rateMeal')} — {t(`mess.meals.${rateTarget.meal}`)}
            </h3>
            <form onSubmit={handleRateSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {['good', 'ok', 'poor'].map((rv) => (
                  <button
                    key={rv}
                    type="button"
                    onClick={() => setRatingVal(rv)}
                    className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                      ratingVal === rv
                        ? 'border-brand-primary bg-brand-primarySoft text-brand-primaryDark'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {t(`mess.ratings.${rv}`)}
                  </button>
                ))}
              </div>
              <input
                type="text"
                maxLength={300}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder={t('mess.ratingCommentPlaceholder')}
                className="campus-input"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRateTarget(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button type="submit" disabled={saving} className="campus-btn-primary">
                  {t('mess.submitRating')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
