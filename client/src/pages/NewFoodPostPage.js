import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Send } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';

const SOURCES = ['mess', 'canteen', 'event'];
const DIETARY_TYPES = ['veg', 'non_veg', 'vegan', 'mixed'];

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function NewFoodPostPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const now = new Date();
  const defaultSafe = new Date(now.getTime() + 3 * 60 * 60 * 1000);

  const [form, setForm] = useState({
    title: '',
    source: 'mess',
    dietaryType: 'veg',
    totalPortions: 10,
    pickupLocation: '',
    contactPhone: '',
    itemsDescription: '',
    cookedAt: toLocalInputValue(now),
    safeUntil: toLocalInputValue(defaultSafe),
  });
  const [photo, setPhoto] = useState(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validateDates() {
    const cooked = new Date(form.cookedAt);
    const safe = new Date(form.safeUntil);
    if (Number.isNaN(cooked.getTime()) || Number.isNaN(safe.getTime())) {
      return 'Valid cookedAt and safeUntil times are required';
    }
    if (safe <= cooked) {
      return 'safeUntil must be after cookedAt';
    }
    if (safe.getTime() - cooked.getTime() > 4 * 60 * 60 * 1000) {
      return 'safeUntil cannot exceed 4 hours after cookedAt';
    }
    if (safe <= new Date()) {
      return 'safeUntil must be in the future';
    }
    return null;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');

    const dateErr = validateDates();
    if (dateErr) {
      setFormError(dateErr);
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('source', form.source);
      fd.append('dietaryType', form.dietaryType);
      fd.append('totalPortions', String(form.totalPortions));
      fd.append('pickupLocation', form.pickupLocation.trim());
      fd.append('contactPhone', form.contactPhone.trim());
      fd.append('itemsDescription', form.itemsDescription.trim());
      fd.append('cookedAt', new Date(form.cookedAt).toISOString());
      fd.append('safeUntil', new Date(form.safeUntil).toISOString());
      if (photo) {
        fd.append('photo', photo);
      }

      await api.post('/food-posts', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      showToast(t('food.postTitle'), 'success');
      navigate('/food');
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('food.postTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('food.postSubtitle')}</p>
        </div>
        <Link
          to="/food"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          {t('nav.foodRescue')}
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {formError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t('complaints.title')}
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">{t('food.source')}</label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {t(`food.sources.${s}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t('food.dietary')}
              </label>
              <select
                value={form.dietaryType}
                onChange={(e) => setForm({ ...form, dietaryType: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {DIETARY_TYPES.map((d) => (
                  <option key={d} value={d}>
                    {t(`food.dietaryTypes.${d}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t('food.totalPortions')}
              </label>
              <input
                type="number"
                min="1"
                required
                value={form.totalPortions}
                onChange={(e) => setForm({ ...form, totalPortions: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t('food.pickupLocation')}
              </label>
              <input
                type="text"
                required
                value={form.pickupLocation}
                onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t('food.contactPhone')}
              </label>
              <input
                type="tel"
                required
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t('food.cookedAt')}
              </label>
              <input
                type="datetime-local"
                required
                value={form.cookedAt}
                onChange={(e) => setForm({ ...form, cookedAt: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">
                {t('food.safeUntil')}
              </label>
              <input
                type="datetime-local"
                required
                value={form.safeUntil}
                onChange={(e) => setForm({ ...form, safeUntil: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t('food.itemsDescription')}
            </label>
            <textarea
              rows={3}
              required
              value={form.itemsDescription}
              onChange={(e) => setForm({ ...form, itemsDescription: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
            />
          </div>

          <div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100">
              <Camera className="h-4 w-4 text-brand-primary" />
              <span>{photo ? photo.name : t('food.photoOptional')}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setPhoto(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>{t('food.postTitle')}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
