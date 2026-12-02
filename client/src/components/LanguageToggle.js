import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';
import { setAppLanguage } from '../i18n';

export default function LanguageToggle() {
  const { i18n, t } = useTranslation();
  const current = i18n.language === 'ta' ? 'ta' : 'en';
  const next = current === 'en' ? 'ta' : 'en';

  return (
    <button
      type="button"
      onClick={() => setAppLanguage(next)}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
      aria-label={t('app.language')}
    >
      <Globe className="h-4 w-4 text-brand-primary" />
      <span>{current === 'en' ? t('app.tamil') : t('app.english')}</span>
    </button>
  );
}
