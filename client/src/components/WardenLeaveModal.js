import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock, X } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';

function toDateTimeLocal(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  // Format as YYYY-MM-DDTHH:mm in local browser time (IST for campus users)
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function WardenLeaveModal({ assignment, eligibleDelegates = [], onClose, onSaved }) {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [onLeaveFrom, setOnLeaveFrom] = useState(
    toDateTimeLocal(assignment?.onLeaveFrom || new Date())
  );
  const [onLeaveTo, setOnLeaveTo] = useState(
    toDateTimeLocal(assignment?.onLeaveTo || new Date(Date.now() + 24 * 60 * 60 * 1000))
  );
  const [delegateToId, setDelegateToId] = useState(
    assignment?.delegateToId?._id || assignment?.delegateToId || ''
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOnLeaveFrom(toDateTimeLocal(assignment?.onLeaveFrom || new Date()));
    setOnLeaveTo(
      toDateTimeLocal(assignment?.onLeaveTo || new Date(Date.now() + 24 * 60 * 60 * 1000))
    );
    setDelegateToId(assignment?.delegateToId?._id || assignment?.delegateToId || '');
  }, [assignment]);

  if (!assignment) return null;

  async function handleEnableLeave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/hostel/warden/assignments/${assignment._id}/leave`, {
        onLeave: true,
        onLeaveFrom: new Date(onLeaveFrom).toISOString(),
        onLeaveTo: new Date(onLeaveTo).toISOString(),
        delegateToId: delegateToId || null,
      });
      showToast(t('hostel.leaveSaved'), 'success');
      onSaved();
      onClose();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDisableLeave() {
    setSaving(true);
    try {
      await api.patch(`/hostel/warden/assignments/${assignment._id}/leave`, {
        onLeave: false,
      });
      showToast(t('hostel.leaveSaved'), 'success');
      onSaved();
      onClose();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  const blockNames = (assignment.blockIds || []).map((b) => b.name).join(', ');
  const levelsLabel = (assignment.levels || []).join(', ');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-brand-primary" />
            <h3 className="text-lg font-bold text-brand-ink">{t('hostel.onLeaveTitle')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-500">
          {blockNames} ({levelsLabel}) — {t(`hostel.${assignment.role}`)}
        </p>

        <form onSubmit={handleEnableLeave} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {t('hostel.leaveFrom')}
            </label>
            <input
              type="datetime-local"
              required
              value={onLeaveFrom}
              onChange={(e) => setOnLeaveFrom(e.target.value)}
              className="campus-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {t('hostel.leaveTo')}
            </label>
            <input
              type="datetime-local"
              required
              value={onLeaveTo}
              onChange={(e) => setOnLeaveTo(e.target.value)}
              className="campus-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {t('hostel.delegateTo')}
            </label>
            <select
              value={delegateToId}
              onChange={(e) => setDelegateToId(e.target.value)}
              className="campus-input mt-1"
            >
              <option value="">{t('hostel.noDelegate')}</option>
              {eligibleDelegates.map((w) => (
                <option key={w._id} value={w._id}>
                  {w.name} ({w.email})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap justify-between gap-2 pt-2">
            {assignment.onLeaveFrom && assignment.onLeaveTo ? (
              <button
                type="button"
                onClick={handleDisableLeave}
                disabled={saving}
                className="min-h-[44px] rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                {t('hostel.disableLeave')}
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
              >
                {t('app.cancel')}
              </button>
              <button type="submit" disabled={saving} className="campus-btn-primary">
                {t('hostel.saveLeave')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
