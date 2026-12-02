import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Copy, Plus, Save, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'];

function todayIstIsoDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export default function ManageMessPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [messes, setMesses] = useState([]);
  const [selectedMessId, setSelectedMessId] = useState(user?.messId || '');
  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);

  // Editor state
  const [menuDate, setMenuDate] = useState(() => todayIstIsoDate());
  const [meals, setMeals] = useState({
    breakfast: [],
    lunch: [],
    snacks: [],
    dinner: [],
  });
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  // Copy last week state
  const [copyStart, setCopyStart] = useState(() => todayIstIsoDate());
  const [copyEnd, setCopyEnd] = useState(() => todayIstIsoDate());
  const [copyOverwrite, setCopyOverwrite] = useState(false);

  // Ratings modal
  const [ratingsData, setRatingsData] = useState(null);

  const loadMessAndMenus = useCallback(async () => {
    setLoading(true);
    try {
      const mRes = await api.get('/mess');
      const messList = mRes.data?.data?.messes || [];
      setMesses(messList);
      const effectiveMessId = selectedMessId || user?.messId || messList[0]?._id || '';
      if (effectiveMessId && effectiveMessId !== selectedMessId) {
        setSelectedMessId(effectiveMessId);
      }
      if (effectiveMessId) {
        const menusRes = await api.get('/mess/menus', {
          params: { messId: effectiveMessId },
        });
        setMenus(menusRes.data?.data?.menus || []);
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedMessId, user?.messId, showToast]);

  useEffect(() => {
    loadMessAndMenus();
  }, [loadMessAndMenus]);

  // Populate editor when menuDate matches an existing published menu
  useEffect(() => {
    const existing = menus.find((m) => m.date === menuDate);
    if (existing) {
      setMeals({
        breakfast: existing.meals?.breakfast || [],
        lunch: existing.meals?.lunch || [],
        snacks: existing.meals?.snacks || [],
        dinner: existing.meals?.dinner || [],
      });
    } else {
      setMeals({ breakfast: [], lunch: [], snacks: [], dinner: [] });
    }
    setReason('');
  }, [menuDate, menus]);

  function addItem(meal) {
    setMeals((prev) => ({
      ...prev,
      [meal]: [...prev[meal], { itemName: '', itemNameTa: '', diet: 'veg' }],
    }));
  }

  function updateItem(meal, idx, field, val) {
    setMeals((prev) => ({
      ...prev,
      [meal]: prev[meal].map((it, i) => (i === idx ? { ...it, [field]: val } : it)),
    }));
  }

  function removeItem(meal, idx) {
    setMeals((prev) => ({
      ...prev,
      [meal]: prev[meal].filter((_, i) => i !== idx),
    }));
  }

  async function handleSaveMenu(e) {
    e.preventDefault();
    if (!selectedMessId) return;
    setSaving(true);
    try {
      await api.put('/mess/menus', {
        messId: selectedMessId,
        date: menuDate,
        meals: {
          breakfast: meals.breakfast.filter((i) => i.itemName.trim()),
          lunch: meals.lunch.filter((i) => i.itemName.trim()),
          snacks: meals.snacks.filter((i) => i.itemName.trim()),
          dinner: meals.dinner.filter((i) => i.itemName.trim()),
        },
        reason: reason.trim(),
      });
      showToast(t('mess.menuSaved'), 'success');
      setReason('');
      loadMessAndMenus();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyLastWeek(e) {
    e.preventDefault();
    if (!selectedMessId) return;
    setSaving(true);
    try {
      const res = await api.post('/mess/menus/copy-last-week', {
        messId: selectedMessId,
        startDate: copyStart,
        endDate: copyEnd,
        overwrite: copyOverwrite,
      });
      showToast(
        t('mess.copiedResult', {
          copied: res.data?.data?.copiedCount || 0,
          skipped: res.data?.data?.skippedCount || 0,
        }),
        'success'
      );
      loadMessAndMenus();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleViewRatings(menuId) {
    try {
      const res = await api.get(`/mess/menus/${menuId}/ratings`);
      setRatingsData(res.data?.data || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  if (loading) return <LoadingState />;

  if (user?.role === 'staff' && !user?.messId) {
    return <EmptyState message={t('mess.noMessStaff')} />;
  }

  const editingPublished = Boolean(menus.find((m) => m.date === menuDate && m.publishedAt));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('mess.manageTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('mess.manageSubtitle')}</p>
        </div>

        {messes.length > 0 && (
          <select
            disabled={user?.role === 'staff'}
            value={selectedMessId}
            onChange={(e) => setSelectedMessId(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold"
          >
            {messes.map((m) => (
              <option key={m._id} value={m._id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Copy Last Week */}
      <section className="campus-card p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Copy className="h-4 w-4 text-brand-primary" />
          <span>{t('mess.copyLastWeekTitle')}</span>
        </h3>
        <form onSubmit={handleCopyLastWeek} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="date"
            required
            value={copyStart}
            onChange={(e) => setCopyStart(e.target.value)}
            aria-label={t('mess.startDate')}
            className="campus-input"
          />
          <input
            type="date"
            required
            value={copyEnd}
            onChange={(e) => setCopyEnd(e.target.value)}
            aria-label={t('mess.endDate')}
            className="campus-input"
          />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={copyOverwrite}
              onChange={(e) => setCopyOverwrite(e.target.checked)}
            />
            <span>{t('mess.overwriteExisting')}</span>
          </label>
          <button type="submit" disabled={saving || !selectedMessId} className="campus-btn-primary">
            {t('mess.copyAction')}
          </button>
        </form>
      </section>

      {/* Menu Editor */}
      <section className="campus-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {t('mess.menuDate')}
            </label>
            <input
              type="date"
              value={menuDate}
              onChange={(e) => setMenuDate(e.target.value)}
              className="campus-input mt-1"
            />
          </div>
          {editingPublished && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
              Published — {t('mess.changeReasonLabel')}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveMenu} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {MEALS.map((meal) => (
              <div
                key={meal}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">{t(`mess.meals.${meal}`)}</h4>
                  <button
                    type="button"
                    onClick={() => addItem(meal)}
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-primary/25 bg-white px-2.5 py-1 text-xs font-semibold text-brand-primary hover:bg-brand-primarySoft"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('mess.addItem')}</span>
                  </button>
                </div>

                {meals[meal].map((item, idx) => (
                  <div key={`${meal}-${idx}`} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      placeholder={t('mess.itemName')}
                      value={item.itemName}
                      onChange={(e) => updateItem(meal, idx, 'itemName', e.target.value)}
                      className="col-span-5 min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder={t('mess.itemNameTa')}
                      value={item.itemNameTa}
                      onChange={(e) => updateItem(meal, idx, 'itemNameTa', e.target.value)}
                      className="col-span-4 min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    <select
                      value={item.diet}
                      onChange={(e) => updateItem(meal, idx, 'diet', e.target.value)}
                      className="col-span-2 min-h-[38px] rounded-lg border border-slate-300 bg-white px-1 text-xs"
                    >
                      <option value="veg">{t('mess.diets.veg')}</option>
                      <option value="non_veg">{t('mess.diets.non_veg')}</option>
                      <option value="egg">{t('mess.diets.egg')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeItem(meal, idx)}
                      className="col-span-1 flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {editingPublished && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('mess.changeReasonLabel')}
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('mess.changeReasonPlaceholder')}
                className="campus-input mt-1"
              />
            </div>
          )}

          <button type="submit" disabled={saving || !selectedMessId} className="campus-btn-primary">
            <Save className="h-4 w-4" />
            <span>{t('mess.publishMenu')}</span>
          </button>
        </form>
      </section>

      {/* Published Menus List + Anonymous Ratings */}
      <section className="space-y-3">
        {menus.map((m) => (
          <div
            key={m._id}
            className="campus-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
          >
            <div>
              <p className="font-bold text-slate-900">
                {m.date} (v{m.version || 1})
              </p>
              <p className="text-slate-500">
                {t('mess.updatedAt', { time: formatIST(m.updatedAt || m.publishedAt) })}
                {m.changes?.length > 0 ? ` • ${m.changes.length} change(s)` : ''}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMenuDate(m.date)}
                className="min-h-[38px] rounded-xl border border-slate-200 px-3 font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('app.edit')}
              </button>
              <button
                type="button"
                onClick={() => handleViewRatings(m._id)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-3 font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>{t('mess.viewRatings')}</span>
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Anonymous Ratings Modal */}
      {ratingsData && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              {t('mess.ratingsModalTitle')} ({ratingsData.date})
            </h3>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {MEALS.map((meal) => {
                const s = ratingsData.summary?.[meal] || { good: 0, ok: 0, poor: 0, total: 0 };
                return (
                  <div key={meal} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="font-bold text-slate-900">{t(`mess.meals.${meal}`)}</p>
                    <p className="mt-1 text-slate-600">
                      {t('mess.ratings.good')}: {s.good} • {t('mess.ratings.ok')}: {s.ok} •{' '}
                      {t('mess.ratings.poor')}: {s.poor}
                    </p>
                  </div>
                );
              })}
            </div>

            {ratingsData.comments?.length === 0 ? (
              <p className="text-xs text-slate-500">{t('mess.noRatingsYet')}</p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                {ratingsData.comments.map((c, idx) => (
                  <div key={idx} className="p-3">
                    <p className="font-bold text-slate-800">
                      {t(`mess.meals.${c.meal}`)} — {t(`mess.ratings.${c.rating}`)}
                    </p>
                    <p className="mt-0.5 text-slate-600">{c.comment}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setRatingsData(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
              >
                {t('app.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
