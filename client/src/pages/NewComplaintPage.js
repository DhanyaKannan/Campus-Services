import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Camera, Send, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const CATEGORIES = ['Electrical', 'Plumbing', 'Carpentry', 'Masonry', 'Painting', 'Cleaning', 'Other'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const MAX_FILES = 3;
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

export default function NewComplaintPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isPendingAllocation = user?.role === 'student' && user?.allocationStatus === 'pending';
  const hasLockedRoom = Boolean(user?.roomNumber);

  const [form, setForm] = useState({
    title: '',
    category: 'Electrical',
    priority: 'medium',
    roomNumber: user?.roomNumber || '',
    description: '',
  });
  const [photos, setPhotos] = useState([]); // [{ file, previewUrl }]
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [duplicateId, setDuplicateId] = useState(null);

  useEffect(() => {
    if (user?.roomNumber) {
      setForm((prev) => ({ ...prev, roomNumber: user.roomNumber }));
    }
  }, [user?.roomNumber]);

  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, [photos]);

  function handleFileChange(e) {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;

    const next = [...photos];
    for (const file of selected) {
      if (next.length >= MAX_FILES) {
        showToast(t('complaints.photoLimitHint'), 'error');
        break;
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        showToast('Only JPEG, PNG, and WebP images are allowed', 'error');
        continue;
      }
      if (file.size > MAX_SIZE_BYTES) {
        showToast('Each photo must be 5 MB or smaller', 'error');
        continue;
      }
      next.push({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setPhotos(next);
    e.target.value = '';
  }

  function removePhoto(index) {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  }

  function validate() {
    const next = {};
    if (form.title.trim().length < 3) next.title = 'Title must be at least 3 characters';
    if (!hasLockedRoom && !form.roomNumber.trim()) next.roomNumber = 'Room number is required';
    if (form.description.trim().length < 5) next.description = 'Description must be at least 5 characters';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submitComplaint(confirmDuplicate = false) {
    setFormError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', form.title.trim());
      formData.append('category', form.category);
      formData.append('priority', form.priority);
      const effectiveRoom = hasLockedRoom ? user.roomNumber : form.roomNumber.trim();
      if (effectiveRoom) {
        formData.append('roomNumber', effectiveRoom);
      }
      formData.append('description', form.description.trim());
      if (user?.hostelBlock) {
        formData.append('hostelBlock', user.hostelBlock);
      }
      if (confirmDuplicate) {
        formData.append('confirmDuplicate', 'true');
      }
      photos.forEach((p) => formData.append('photos', p.file));

      const res = await api.post('/complaints', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      showToast(t('complaints.submitted'), 'success');
      const createdId = res.data?.data?.complaint?._id;
      navigate(createdId ? `/complaints/${createdId}` : '/complaints');
    } catch (err) {
      const existingId = err?.response?.data?.data?.existingComplaintId;
      if (err?.response?.status === 409 && existingId) {
        setDuplicateId(existingId);
      } else {
        setFormError(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitComplaint(false);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('complaints.newTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('complaints.newSubtitle')}</p>
        </div>
        <Link
          to="/complaints"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          {t('complaints.backToList')}
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {isPendingAllocation ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
            <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
            <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
          </div>
        ) : (
          <>
            {formError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('complaints.hostelBlock')}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={user?.hostelBlock || 'Not set'}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 text-sm text-slate-600"
                  />
                </div>

                <div>
                  <label htmlFor="roomNumber" className="block text-sm font-medium text-slate-700">
                    {t('complaints.roomNumber')}
                  </label>
                  <input
                    id="roomNumber"
                    type="text"
                    readOnly={hasLockedRoom}
                    value={hasLockedRoom ? user.roomNumber : form.roomNumber}
                    onChange={(e) => {
                      if (!hasLockedRoom) setForm({ ...form, roomNumber: e.target.value });
                    }}
                    placeholder="204"
                    className={`mt-1 min-h-[44px] w-full rounded-xl border px-3.5 text-sm outline-none ${
                      hasLockedRoom
                        ? 'border-slate-200 bg-slate-100 text-slate-600'
                        : 'border-slate-300 focus:border-brand-primary'
                    }`}
                  />
                  {errors.roomNumber && <p className="mt-1 text-xs text-rose-600">{errors.roomNumber}</p>}
                </div>
              </div>

              {(user?.level || user?.hostelType || user?.roomType) && (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 sm:grid-cols-3">
                  <div>
                    <span className="font-semibold text-slate-800">{t('complaints.level')}:</span>{' '}
                    {user.level || '-'}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">{t('complaints.hostelType')}:</span>{' '}
                    {user.hostelType ? t(`hostel.${user.hostelType}`) : '-'}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">{t('complaints.roomType')}:</span>{' '}
                    {user.roomType || '-'}
                  </div>
                </div>
              )}

          <div>
            <label htmlFor="title" className="block text-sm font-medium text-slate-700">
              {t('complaints.title')}
            </label>
            <input
              id="title"
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-brand-primary"
            />
            {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title}</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="category" className="block text-sm font-medium text-slate-700">
                {t('complaints.category')}
              </label>
              <select
                id="category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`complaints.categories.${c}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="priority" className="block text-sm font-medium text-slate-700">
                {t('complaints.priority')}
              </label>
              <select
                id="priority"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`complaints.priorities.${p}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-slate-700">
              {t('complaints.description')}
            </label>
            <textarea
              id="description"
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 p-3.5 text-sm outline-none focus:border-brand-primary"
            />
            {errors.description && (
              <p className="mt-1 text-xs text-rose-600">{errors.description}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              {t('complaints.photos')}
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {photos.length < MAX_FILES && (
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <Camera className="h-4 w-4 text-brand-primary" />
                  <span>{t('complaints.photoLimitHint')}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-3">
                {photos.map((p, idx) => (
                  <div
                    key={p.previewUrl}
                    className="relative overflow-hidden rounded-xl border border-slate-200"
                  >
                    <img
                      src={p.previewUrl}
                      alt={`Preview ${idx + 1}`}
                      className="h-28 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(idx)}
                      className="absolute right-1.5 top-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/75 text-white hover:bg-rose-600"
                      aria-label="Remove photo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-primaryDark disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? t('complaints.submitting') : t('complaints.submit')}</span>
          </button>
        </form>
          </>
        )}
      </div>

      {/* Duplicate Warning Dialog */}
      {duplicateId && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-amber-700">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900">{t('complaints.duplicateTitle')}</h3>
            </div>
            <p className="mt-2 text-sm text-slate-600">{t('complaints.duplicateBody')}</p>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDuplicateId(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {t('app.cancel')}
              </button>
              <Link
                to={`/complaints/${duplicateId}`}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-4 text-sm font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
              >
                {t('complaints.viewExisting')}
              </Link>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setDuplicateId(null);
                  submitComplaint(true);
                }}
                className="min-h-[44px] rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700"
              >
                {t('complaints.submitAnyway')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
