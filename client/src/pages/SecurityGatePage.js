import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  LogIn,
  LogOut,
  ShieldAlert,
  StopCircle,
  XCircle,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import PrivatePhoto from '../components/PrivatePhoto';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';
import { outPassStatusClass } from './OutPassPage';

export default function SecurityGatePage({ mode = 'verify' }) {
  const { t } = useTranslation();
  const { showToast } = useToast();

  // Verify mode state
  const [rollNumber, setRollNumber] = useState('');
  const [code, setCode] = useState('');
  const [lastVerifiedCode, setLastVerifiedCode] = useState('');
  const [lastMethod, setLastMethod] = useState('code');
  const [verification, setVerification] = useState(null);
  const [gateNote, setGateNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Camera QR scan state
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  // List mode state ('currently-out' | 'overdue')
  const [listItems, setListItems] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const loadList = useCallback(async () => {
    if (mode === 'verify') return;
    setListLoading(true);
    setListError('');
    try {
      const endpoint = mode === 'overdue' ? '/gate/overdue' : '/gate/currently-out';
      const res = await api.get(endpoint);
      setListItems(res.data?.data?.passes || []);
    } catch (err) {
      setListError(getErrorMessage(err));
    } finally {
      setListLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== 'verify') {
      stopCamera();
      loadList();
    }
  }, [mode, loadList, stopCamera]);

  const runVerify = useCallback(
    async ({ passId, roll, verifyCode, method }) => {
      setBusy(true);
      try {
        const res = await api.post('/gate/verify', {
          ...(passId ? { passId } : { rollNumber: roll.trim().toUpperCase() }),
          code: verifyCode.trim(),
        });
        setVerification(res.data?.data?.verification || null);
        setLastVerifiedCode(verifyCode.trim());
        setLastMethod(method);
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
      } finally {
        setBusy(false);
      }
    },
    [showToast]
  );

  async function startCamera() {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(t('gate.cameraUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        const scanTick = () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !streamRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const qr = jsQR(imgData.data, imgData.width, imgData.height);
              if (qr?.data) {
                try {
                  const parsed = JSON.parse(qr.data);
                  if (parsed?.passId && parsed?.code) {
                    stopCamera();
                    runVerify({
                      passId: parsed.passId,
                      verifyCode: String(parsed.code),
                      method: 'qr',
                    });
                    return;
                  }
                } catch {
                  // Ignore non-OutPass QR payloads
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanTick);
        };
        rafRef.current = requestAnimationFrame(scanTick);
      });
    } catch {
      setCameraError(t('gate.cameraUnsupported'));
      stopCamera();
    }
  }

  function handleManualVerify(e) {
    e.preventDefault();
    runVerify({ roll: rollNumber, verifyCode: code, method: 'code' });
  }

  async function handleRecordOut() {
    if (!verification?.pass?._id) return;
    setBusy(true);
    try {
      await api.post('/gate/out', {
        passId: verification.pass._id,
        code: lastVerifiedCode,
        method: lastMethod,
        note: gateNote.trim(),
      });
      showToast(t('gate.outRecorded'), 'success');
      setGateNote('');
      setVerification(null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordIn(targetPassId, withCode = true) {
    setBusy(true);
    try {
      await api.post('/gate/in', {
        passId: targetPassId,
        ...(withCode && lastVerifiedCode ? { code: lastVerifiedCode } : {}),
        method: withCode ? lastMethod : 'code',
        note: gateNote.trim(),
      });
      showToast(t('gate.inRecorded'), 'success');
      setGateNote('');
      if (mode === 'verify') {
        setVerification(null);
      } else {
        loadList();
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (mode !== 'verify') {
    const title = mode === 'overdue' ? t('gate.overdueTitle') : t('gate.currentlyOutTitle');
    const emptyMsg = mode === 'overdue' ? t('gate.emptyOverdue') : t('gate.emptyCurrentlyOut');

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
        </div>

        {listLoading ? (
          <LoadingState />
        ) : listError ? (
          <ErrorState message={listError} onRetry={loadList} />
        ) : listItems.length === 0 ? (
          <EmptyState message={emptyMsg} />
        ) : (
          <div className="space-y-3">
            {listItems.map((item) => (
              <div
                key={item._id}
                className="campus-card flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="flex items-center gap-4">
                  {item.student?.profilePhotoUrl && (
                    <PrivatePhoto
                      fileId={item.student.profilePhotoUrl.replace('/api/files/', '')}
                      className="h-14 w-14 rounded-xl border border-slate-200 object-cover"
                    />
                  )}
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono font-bold text-white">
                        {item.student?.rollNumber}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {item.student?.name}
                      </span>
                      {item.isOverdue && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-800">
                          {t('gate.minutesLate', { minutes: item.overdueMinutes })}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600">
                      {item.student?.hostelBlock} ({item.student?.level}) • Return by:{' '}
                      {formatIST(item.effectiveEnd)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRecordIn(item._id, false)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white hover:bg-brand-primaryDark"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{t('gate.recordIn')}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  let verdictCardStyle = 'border-rose-300 bg-rose-50 text-rose-950';
  if (verification?.gateColor === 'green') {
    verdictCardStyle = 'border-emerald-300 bg-emerald-50 text-emerald-950';
  } else if (verification?.gateColor === 'amber') {
    verdictCardStyle = 'border-amber-300 bg-amber-50 text-amber-950';
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('gate.title')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('gate.subtitle')}</p>
      </div>

      {/* Scanner & Manual Entry */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="campus-card space-y-4 p-5">
          {!scanning ? (
            <button type="button" onClick={startCamera} className="campus-btn-primary w-full">
              <Camera className="h-4 w-4" />
              <span>{t('gate.scanQr')}</span>
            </button>
          ) : (
            <div className="space-y-3">
              <video ref={videoRef} className="w-full rounded-xl border border-slate-200 bg-black" muted playsInline />
              <canvas ref={canvasRef} className="hidden" />
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700 hover:bg-rose-100"
              >
                <StopCircle className="h-4 w-4" />
                <span>{t('gate.stopScan')}</span>
              </button>
            </div>
          )}

          {cameraError && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {cameraError}
            </p>
          )}
        </section>

        <section className="campus-card p-5">
          <form onSubmit={handleManualVerify} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('gate.rollNumber')}
              </label>
              <input
                type="text"
                required
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="24CS001"
                className="campus-input mt-1 uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('gate.code')}</label>
              <input
                type="text"
                required
                maxLength={6}
                pattern="\d{6}"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="campus-input mt-1 font-mono text-lg tracking-widest"
              />
            </div>

            <button type="submit" disabled={busy} className="campus-btn-primary w-full">
              {t('gate.verifyAction')}
            </button>
          </form>
        </section>
      </div>

      {/* Verification Result Card */}
      {verification && (
        <section className="campus-card overflow-hidden">
          <div className={`flex items-center justify-between border-b p-5 ${verdictCardStyle}`}>
            <div className="flex items-center gap-3">
              {verification.valid ? (
                verification.gateColor === 'amber' ? (
                  <ShieldAlert className="h-7 w-7 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                )
              ) : (
                <XCircle className="h-7 w-7 text-rose-600" />
              )}
              <div>
                <p className="text-xl font-extrabold tracking-tight">
                  {verification.valid ? t('gate.validVerdict') : t('gate.notValidVerdict')}
                </p>
                <p className="text-xs font-semibold">{verification.reason}</p>
              </div>
            </div>
            {verification.pass?.status && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${outPassStatusClass(
                  verification.pass.status
                )}`}
              >
                {t(`outPass.statuses.${verification.pass.status}`)}
              </span>
            )}
          </div>

          {verification.pass && (
            <div className="space-y-5 p-6">
              <div className="flex flex-wrap items-center gap-4">
                {verification.pass.student?.profilePhotoUrl && (
                  <PrivatePhoto
                    fileId={verification.pass.student.profilePhotoUrl.replace('/api/files/', '')}
                    className="h-24 w-24 rounded-2xl border border-slate-200 object-cover"
                  />
                )}
                <div className="space-y-1">
                  <p className="text-lg font-extrabold text-slate-900">
                    {verification.pass.student?.name}
                  </p>
                  <p className="font-mono text-sm font-bold text-slate-700">
                    {verification.pass.student?.rollNumber}
                  </p>
                  <p className="text-xs text-slate-600">
                    {verification.pass.student?.hostelBlock} • {verification.pass.student?.level} (
                    {verification.pass.student?.hostelType})
                  </p>
                </div>
              </div>

              {/* Segment Timeline */}
              <div className="space-y-1.5 border-l-2 border-slate-200 pl-4 text-xs">
                {(verification.pass.segments || []).map((s, idx) => (
                  <p key={s._id || idx} className="text-slate-700">
                    <span className="font-bold uppercase">{s.kind}</span> ({s.status}):{' '}
                    {formatIST(s.from)} → {formatIST(s.to)}
                  </p>
                ))}
              </div>

              {/* Gate Actions */}
              {(verification.canRecordOut || verification.canRecordIn) && (
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <input
                    type="text"
                    value={gateNote}
                    onChange={(e) => setGateNote(e.target.value)}
                    placeholder={t('gate.optionalNote')}
                    className="campus-input"
                  />
                  <div className="flex flex-wrap gap-3">
                    {verification.canRecordOut && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRecordOut}
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700"
                      >
                        <LogOut className="h-5 w-5" />
                        <span>{t('gate.recordOut')}</span>
                      </button>
                    )}
                    {verification.canRecordIn && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRecordIn(verification.pass._id, true)}
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white hover:bg-brand-primaryDark"
                      >
                        <LogIn className="h-5 w-5" />
                        <span>{t('gate.recordIn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
