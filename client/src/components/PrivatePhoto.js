import { useEffect, useState } from 'react';
import api from '../api/axios';

/**
 * Loads a private photo using the authenticated Axios Bearer client and renders an object URL.
 */
export default function PrivatePhoto({ fileId, alt = 'Complaint photo', className = '' }) {
  const [objectUrl, setObjectUrl] = useState(null);
  const [failed, setFailed] = useState(false);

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

  return <img src={objectUrl} alt={alt} className={className} />;
}
