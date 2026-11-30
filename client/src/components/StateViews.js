import { useTranslation } from 'react-i18next';
import { AlertTriangle, Inbox } from 'lucide-react';

export function LoadingState({ fullScreen = false }) {
  const { t } = useTranslation();
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 p-8 ${
        fullScreen ? 'min-h-screen' : 'min-h-[200px]'
      }`}
    >
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600" />
      <p className="text-sm font-medium text-slate-600">{t('app.loading')}</p>
    </div>
  );
}

export function EmptyState({ message }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
      <Inbox className="mb-3 h-10 w-10 text-slate-400" />
      <p className="text-sm font-medium text-slate-600">{message || t('app.noResults')}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900 sm:flex-row">
      <div className="flex items-center gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
        <p className="text-sm font-medium">{message || t('app.errorGeneric')}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
        >
          {t('app.retry')}
        </button>
      )}
    </div>
  );
}
