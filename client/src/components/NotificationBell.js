import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Briefcase, CheckCheck, ClipboardList, ShieldCheck, Utensils } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../api/axios';
import { formatIST } from '../utils/date';

function getTypeIcon(type) {
  switch (type) {
    case 'complaint':
      return { Icon: ClipboardList, style: 'bg-brand-primarySoft text-brand-primary' };
    case 'food':
      return { Icon: Utensils, style: 'bg-emerald-100 text-emerald-800' };
    case 'freelancer':
      return { Icon: Briefcase, style: 'bg-info/15 text-info' };
    default:
      return { Icon: ShieldCheck, style: 'bg-brand-accent/25 text-brand-accentText' };
  }
}

export default function NotificationBell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await api.get('/notifications', { params: { limit: 12 } });
      setNotifications(res.data?.data?.notifications || []);
      setUnreadCount(res.data?.data?.unreadCount || 0);
    } catch {
      // Fail silently in background bell polling
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications(false);
    const interval = setInterval(() => {
      fetchNotifications(false);
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutsideClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  function toggleDropdown() {
    const next = !open;
    setOpen(next);
    if (next) {
      fetchNotifications(true);
    }
  }

  async function handleNotificationClick(item) {
    if (!item.readAt) {
      try {
        await api.patch(`/notifications/${item._id}/read`);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, readAt: new Date().toISOString() } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore read update errors on navigation
      }
    }
    setOpen(false);
    const targetLink =
      item.link ||
      (item.refType === 'complaint' && item.refId ? `/complaints/${item.refId}` : '');
    if (targetLink) {
      navigate(targetLink);
    }
  }

  async function handleMarkAllRead() {
    try {
      await api.patch('/notifications/read-all');
      const nowIso = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || nowIso })));
      setUnreadCount(0);
    } catch {
      // Ignore transient error
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggleDropdown}
        aria-label={t('notifications.title')}
        aria-expanded={open}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
      >
        <Bell className="h-4.5 w-4.5" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl ring-1 ring-slate-900/5 sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 bg-brand-cream/60 px-4 py-3">
            <h3 className="text-sm font-bold text-brand-ink">{t('notifications.title')}</h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-primary transition hover:bg-brand-primarySoft"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>{t('notifications.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">{t('common.loading')}</div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {t('notifications.empty')}
              </div>
            ) : (
              notifications.map((item) => {
                const { Icon, style } = getTypeIcon(item.type);
                const unread = !item.readAt;
                return (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-brand-surface ${
                      unread ? 'bg-brand-primarySoft/45' : 'bg-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-brand-ink">{item.title}</p>
                        {unread && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-primary" />}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                        {item.body || item.message}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">{formatIST(item.createdAt)}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
