import { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import api from '../api/axios';

/**
 * Loads a private photo using the authenticated Axios Bearer client, renders an object URL,
 * and opens a full-screen lightbox modal when clicked.
 */
export default function PrivatePhoto({ fileId, alt = 'Complaint photo', className = '' }) {
  const [objectUrl, setObjectUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl = null;

    async function load() {
      setFailed(false);
      try {
        const res = await api.get(`/files/${encodeURIComponent(fileId)}`, {
          responseType: 'blob',
        });
        if (!active) return;
        createdUrl = URL.createObjectURL(res.data);
        setObjectUrl(createdUrl);
      } catch {
        if (active) setFailed(true);
      }
    }

    load();
    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [fileId]);

  useEffect(() => {
    if (!lightboxOpen) return undefined;
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs text-slate-500 ${className}`}
      >
        Photo unavailable
      </div>
    );
  }

  if (!objectUrl) {
    return (
      <div
        className={`animate-pulse rounded-xl border border-slate-200 bg-slate-100 ${className}`}
      />
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setLightboxOpen(true)}
        className="group relative block w-full overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
        title="Click to enlarge photo"
      >
        <img src={objectUrl} alt={alt} className={className} />
        <span className="pointer-events-none absolute bottom-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/65 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100">
          <Maximize2 className="h-4 w-4" />
        </span>
      </button>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close photo preview"
            className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={objectUrl}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
