import { useTranslation } from 'react-i18next';
import { AlertTriangle, Inbox } from 'lucide-react';

export function LoadingState({ fullScreen = false }) {
  const { t } = useTranslation();
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3.5 p-8 ${
        fullScreen ? 'min-h-screen' : 'min-h-[220px]'
      }`}
    >
      <div className="relative h-11 w-11">
        <div className="absolute inset-0 rounded-full border-4 border-brand-primarySoft" />
        <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-brand-primary" />
      </div>
      <p className="text-sm font-medium text-slate-500">{t('app.loading')}</p>
    </div>
  );
}

export function EmptyState({ message }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/90 bg-white/80 px-6 py-12 text-center shadow-soft">
      <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <Inbox className="h-7 w-7" />
      </div>
      <p className="max-w-md text-sm font-medium text-slate-600">{message || t('app.noResults')}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50/90 p-5 text-rose-900 shadow-soft sm:flex-row">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium">{message || t('app.errorGeneric')}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
        >
          {t('app.retry')}
        </button>
      )}
    </div>
  );
}
