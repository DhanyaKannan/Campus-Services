import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../context/ToastContext';

export default function CopyPhoneButton({ phone, className = '' }) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!phone) return null;

  async function handleCopy(e) {
    e.preventDefault();
    e.stopPropagation();

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(phone);
      } else {
        const el = document.createElement('textarea');
        el.value = phone;
        el.setAttribute('readonly', '');
        el.style.position = 'absolute';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      showToast(t('common.phoneCopied'), 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(t('common.copyFailed'), 'error');
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={t('common.copyPhone')}
      aria-label={`${t('common.copyPhone')} ${phone}`}
      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-brand-primary/30 hover:bg-brand-primarySoft/70 hover:text-brand-primaryDark ${className}`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          <span className="text-emerald-700">{t('common.copied')}</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          <span>{t('common.copy')}</span>
        </>
      )}
    </button>
  );
}
