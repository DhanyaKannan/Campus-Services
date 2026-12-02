import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

function getPageNumbers(current, total) {
  if (total <= 5) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages = new Set([1, total, current - 1, current, current + 1]);
  return Array.from(pages)
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
}

export default function Pagination({ meta, onPageChange }) {
  const { t } = useTranslation();

  if (!meta || meta.totalPages <= 1) {
    return null;
  }

  const { page, totalPages, total } = meta;
  const pageNumbers = getPageNumbers(page, totalPages);

  function goTo(targetPage) {
    if (targetPage < 1 || targetPage > totalPages || targetPage === page) return;
    onPageChange(targetPage);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-sm sm:flex-row">
      <p className="text-xs font-medium text-slate-600">
        {t('common.paginationSummary', { page, totalPages, total })}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => goTo(page - 1)}
          disabled={page <= 1}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>{t('common.prev')}</span>
        </button>

        {pageNumbers.map((num, index) => {
          const prevNum = pageNumbers[index - 1];
          const showEllipsis = prevNum && num - prevNum > 1;
          return (
            <span key={num} className="inline-flex items-center gap-1.5">
              {showEllipsis && <span className="px-1 text-xs text-slate-400">...</span>}
              <button
                type="button"
                onClick={() => goTo(num)}
                aria-current={num === page ? 'page' : undefined}
                className={`inline-flex h-[38px] min-w-[38px] items-center justify-center rounded-xl px-2.5 text-xs font-bold transition ${
                  num === page
                    ? 'bg-brand-primary text-white shadow-sm shadow-brand-primary/20'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {num}
              </button>
            </span>
          );
        })}

        <button
          type="button"
          onClick={() => goTo(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>{t('common.next')}</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
