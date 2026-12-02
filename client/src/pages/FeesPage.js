import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  Trash2,
  Edit3,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

function feeStatusBadge(status) {
  switch (status) {
    case 'paid':
      return 'bg-emerald-100 text-emerald-800';
    case 'partial':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-rose-100 text-rose-800';
  }
}

export default function FeesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  if (user?.role === 'student') {
    return (
      <StudentFeesView
        isPending={user?.allocationStatus === 'pending'}
        t={t}
        showToast={showToast}
      />
    );
  }

  return <StaffAdminWardenFeesView user={user} t={t} showToast={showToast} />;
}

function StudentFeesView({ isPending, t }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(!isPending);
  const [error, setError] = useState('');

  const loadMyFees = useCallback(async () => {
    if (isPending) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/fees/my');
      setData(res.data?.data || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isPending]);

  useEffect(() => {
    loadMyFees();
  }, [loadMyFees]);

  if (isPending) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">{t('fees.title')}</h2>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
          <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
          <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
        </div>
      </div>
    );
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadMyFees} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('fees.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {data?.rollNumber} • {data?.blockName} ({data?.level} / {data?.roomType}) •{' '}
            {data?.academicYear}
          </p>
        </div>

        {data?.paymentPortalUrl ? (
          <a
            href={data.paymentPortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="campus-btn-primary"
          >
            <span>{t('fees.openPortalBtn')}</span>
            <ExternalLink className="h-4 w-4" />
          </a>
        ) : (
          <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            {t('fees.portalNotConfigured')}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          { label: t('fees.hostelFeeLabel'), bucket: data?.hostelFee },
          { label: t('fees.breakageDepositLabel'), bucket: data?.breakageDeposit },
        ].map((card) => (
          <div key={card.label} className="campus-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{card.label}</h3>
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-bold ${feeStatusBadge(
                  card.bucket?.status
                )}`}
              >
                {t(`fees.statuses.${card.bucket?.status || 'unpaid'}`)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">{t('fees.due')}</p>
                <p className="mt-1 text-base font-bold text-slate-900">
                  ₹{card.bucket?.amountDue ?? 0}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-emerald-700">{t('fees.paid')}</p>
                <p className="mt-1 text-base font-bold text-emerald-800">
                  ₹{card.bucket?.amountPaid ?? 0}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 p-3">
                <p className="text-rose-700">{t('fees.balance')}</p>
                <p className="mt-1 text-base font-bold text-rose-800">
                  ₹{card.bucket?.balance ?? 0}
                </p>
              </div>
            </div>

            {card.bucket?.payments?.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                {card.bucket.payments.map((p, idx) => (
                  <div key={`${p.receiptNo}-${idx}`} className="flex justify-between text-slate-600">
                    <span>
                      {t('fees.receiptNo')}: <strong>{p.receiptNo}</strong>
                    </span>
                    <span>
                      ₹{p.amountPaid} ({formatIST(p.paidOn)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StaffAdminWardenFeesView({ user, t, showToast }) {
  const isOffice = user?.role === 'office';
  const isAdmin = user?.role === 'admin';
  const isWarden = user?.role === 'warden';

  const defaultTab = isOffice ? 'import' : 'records';
  const [tab, setTab] = useState(defaultTab);
  const [loading, setLoading] = useState(true);

  const [records, setRecords] = useState([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [filters, setFilters] = useState({
    academicYear: '',
    level: '',
    hostelFeeStatus: '',
    breakageStatus: '',
    search: '',
  });

  // CSV Import state
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('fees.csv');
  const [preview, setPreview] = useState(null);
  const [imports, setImports] = useState([]);
  const [busy, setBusy] = useState(false);

  // Structures state
  const [structures, setStructures] = useState([]);
  const [structureModal, setStructureModal] = useState(null);
  const [structureForm, setStructureForm] = useState({
    academicYear: '2026-2027',
    level: 'UG',
    roomType: 'standard',
    hostelFee: '',
    breakageDeposit: '',
    notes: '',
  });

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.academicYear) params.academicYear = filters.academicYear;
      if (filters.level) params.level = filters.level;
      if (filters.hostelFeeStatus) params.hostelFeeStatus = filters.hostelFeeStatus;
      if (filters.breakageStatus) params.breakageStatus = filters.breakageStatus;
      if (filters.search.trim()) params.search = filters.search.trim();

      const endpoint = isWarden ? '/fees/warden/list' : '/fees/records';
      const res = await api.get(endpoint, { params });
      setRecords(res.data?.data?.records || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, isWarden, showToast]);

  const loadImports = useCallback(async () => {
    if (!isOffice && !isAdmin) return;
    try {
      const res = await api.get('/fees/imports');
      setImports(res.data?.data?.imports || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [isOffice, isAdmin, showToast]);

  const loadStructures = useCallback(async () => {
    try {
      const res = await api.get('/fees/structures');
      setStructures(res.data?.data?.structures || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [showToast]);

  useEffect(() => {
    if (tab === 'records') loadRecords();
    if (tab === 'import') {
      loadImports();
      setLoading(false);
    }
    if (tab === 'structures') {
      loadStructures();
      setLoading(false);
    }
  }, [tab, loadRecords, loadImports, loadStructures]);

  async function handlePreviewCsv() {
    if (!csvText.trim()) return;
    setBusy(true);
    try {
      const res = await api.post('/fees/imports/preview', { csvText, fileName: csvFileName });
      setPreview(res.data?.data?.preview || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmCsv() {
    if (!csvText.trim()) return;
    setBusy(true);
    try {
      const res = await api.post('/fees/imports/confirm', { csvText, fileName: csvFileName });
      const b = res.data?.data?.batch;
      showToast(
        t('fees.importConfirmed', {
          recorded: b?.recordedCount || 0,
          skipped: b?.skippedDuplicateCount || 0,
        }),
        'success'
      );
      setPreview(null);
      setCsvText('');
      loadImports();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleExportUnpaid() {
    try {
      const params = {};
      if (filters.academicYear) params.academicYear = filters.academicYear;
      if (filters.level) params.level = filters.level;
      const res = await api.get('/fees/warden/export', { params, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'unpaid-hostel-fees.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleSendReminders() {
    if (selectedStudentIds.length === 0) return;
    setBusy(true);
    try {
      const res = await api.post('/fees/warden/remind', {
        studentIds: selectedStudentIds,
        academicYear: filters.academicYear || undefined,
      });
      const d = res.data?.data;
      showToast(
        t('fees.remindersSent', {
          sent: d?.sentCount || 0,
          skipped: (d?.skippedCooldownCount || 0) + (d?.skippedNoDuesCount || 0),
        }),
        'success'
      );
      setSelectedStudentIds([]);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveStructure(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        academicYear: structureForm.academicYear.trim(),
        level: structureForm.level,
        roomType: structureForm.roomType.trim().toLowerCase(),
        hostelFee: Number(structureForm.hostelFee),
        breakageDeposit: Number(structureForm.breakageDeposit),
        notes: structureForm.notes.trim(),
      };
      if (structureModal.mode === 'create') {
        await api.post('/fees/structures', payload);
      } else {
        await api.patch(`/fees/structures/${structureModal.item._id}`, payload);
      }
      showToast(t('fees.structureSaved'), 'success');
      setStructureModal(null);
      loadStructures();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteStructure(st) {
    if (!window.confirm(t('fees.confirmDeleteStructure'))) return;
    try {
      await api.delete(`/fees/structures/${st._id}`);
      showToast(t('fees.structureDeleted'), 'success');
      loadStructures();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('fees.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('fees.subtitle')}</p>
        </div>

        <div className="campus-card flex flex-wrap gap-1.5 p-1.5">
          {(isOffice || isAdmin) && (
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
                tab === 'import' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('fees.importTab')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('records')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
              tab === 'records' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t('fees.scopedTab')}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('structures')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
                tab === 'structures' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('fees.structuresTab')}
            </button>
          )}
        </div>
      </div>

      {tab === 'records' && (
        <div className="space-y-4">
          <div className="campus-card flex flex-wrap items-end gap-3 p-4">
            <input
              type="text"
              placeholder={t('hostel.searchAllocationsPlaceholder')}
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="min-h-[40px] flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 text-xs"
            />
            <select
              value={filters.hostelFeeStatus}
              onChange={(e) => setFilters({ ...filters, hostelFeeStatus: e.target.value })}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="">{t('fees.hostelFeeLabel')}: All</option>
              <option value="paid">{t('fees.statuses.paid')}</option>
              <option value="partial">{t('fees.statuses.partial')}</option>
              <option value="unpaid">{t('fees.statuses.unpaid')}</option>
            </select>
            <select
              value={filters.breakageStatus}
              onChange={(e) => setFilters({ ...filters, breakageStatus: e.target.value })}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="">{t('fees.breakageDepositLabel')}: All</option>
              <option value="paid">{t('fees.statuses.paid')}</option>
              <option value="partial">{t('fees.statuses.partial')}</option>
              <option value="unpaid">{t('fees.statuses.unpaid')}</option>
            </select>

            {(isWarden || isAdmin) && (
              <>
                <button
                  type="button"
                  onClick={handleExportUnpaid}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4" />
                  <span>{t('fees.exportUnpaidCsv')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy || selectedStudentIds.length === 0}
                  onClick={handleSendReminders}
                  className="campus-btn-primary text-xs disabled:opacity-50"
                >
                  <Bell className="h-4 w-4" />
                  <span>{t('fees.sendRemindersBtn', { count: selectedStudentIds.length })}</span>
                </button>
              </>
            )}
          </div>

          {loading ? (
            <LoadingState />
          ) : records.length === 0 ? (
            <EmptyState message={t('fees.emptyRecords')} />
          ) : (
            <div className="campus-card overflow-x-auto p-5">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    {(isWarden || isAdmin) && <th className="py-2 pr-2">Select</th>}
                    <th className="py-2 pr-3">Roll No</th>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Block / Room</th>
                    <th className="py-2 pr-3">{t('fees.hostelFeeLabel')}</th>
                    <th className="py-2">{t('fees.breakageDepositLabel')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.map((r) => (
                    <tr key={r.allocationId}>
                      {(isWarden || isAdmin) && (
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            disabled={!r.studentId}
                            checked={Boolean(r.studentId && selectedStudentIds.includes(r.studentId))}
                            onChange={(e) => {
                              if (!r.studentId) return;
                              setSelectedStudentIds((prev) =>
                                e.target.checked
                                  ? [...prev, r.studentId]
                                  : prev.filter((id) => id !== r.studentId)
                              );
                            }}
                          />
                        </td>
                      )}
                      <td className="py-2.5 pr-3 font-mono font-bold">{r.rollNumber}</td>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{r.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {r.level} ({r.roomType})
                        </p>
                      </td>
                      <td className="py-2.5 pr-3">
                        {r.blockName} • {r.roomNumber}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${feeStatusBadge(
                            r.hostelFee.status
                          )}`}
                        >
                          {t(`fees.statuses.${r.hostelFee.status}`)}
                        </span>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          ₹{r.hostelFee.amountPaid} / ₹{r.hostelFee.amountDue}
                          {r.hostelFee.latestPaidOn
                            ? ` • ${formatIST(r.hostelFee.latestPaidOn)}`
                            : ''}
                        </p>
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${feeStatusBadge(
                            r.breakageDeposit.status
                          )}`}
                        >
                          {t(`fees.statuses.${r.breakageDeposit.status}`)}
                        </span>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          ₹{r.breakageDeposit.amountPaid} / ₹{r.breakageDeposit.amountDue}
                          {r.breakageDeposit.latestPaidOn
                            ? ` • ${formatIST(r.breakageDeposit.latestPaidOn)}`
                            : ''}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'import' && (isOffice || isAdmin) && (
        <div className="space-y-6">
          <div className="campus-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FileSpreadsheet className="h-4 w-4 text-brand-primary" />
              <span>{t('fees.importTab')}</span>
            </div>
            <p className="text-xs text-slate-600">{t('fees.csvHint')}</p>

            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setCsvFileName(file.name);
                const reader = new FileReader();
                reader.onload = () => setCsvText(String(reader.result || ''));
                reader.readAsText(file);
              }}
              className="text-xs"
            />

            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setPreview(null);
              }}
              placeholder="rollNumber,academicYear,itemType,amountPaid,paidOn,receiptNo"
              className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !csvText.trim()}
                onClick={handlePreviewCsv}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {t('fees.previewImportBtn')}
              </button>
              <button
                type="button"
                disabled={busy || !csvText.trim()}
                onClick={handleConfirmCsv}
                className="campus-btn-primary text-xs"
              >
                {t('fees.confirmImportBtn')}
              </button>
            </div>

            {preview && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <p className="font-bold text-slate-900">
                  {t('fees.previewSummary', {
                    total: preview.totalRows,
                    valid: preview.validCount,
                    duplicates: preview.duplicateCount,
                    errors: preview.errorCount,
                  })}
                </p>
                {preview.errors?.length > 0 && (
                  <ul className="space-y-1 text-rose-700">
                    {preview.errors.map((err, idx) => (
                      <li key={idx}>
                        Row {err.row} ({err.rollNumber || '-'}): {err.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="campus-card p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900">{t('fees.importHistoryTitle')}</h3>
            {imports.length === 0 ? (
              <EmptyState message={t('fees.emptyRecords')} />
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {imports.map((b) => (
                  <div key={b._id} className="flex flex-wrap justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-bold text-slate-900">{b.fileName}</p>
                      <p className="text-slate-500">
                        {b.importedBy?.name} • {formatIST(b.createdAt)}
                      </p>
                    </div>
                    <p className="font-semibold text-slate-700">
                      Recorded: {b.recordedCount} | Skipped: {b.skippedDuplicateCount} | Errors:{' '}
                      {b.errorCount}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'structures' && isAdmin && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setStructureForm({
                  academicYear: '2026-2027',
                  level: 'UG',
                  roomType: 'standard',
                  hostelFee: '',
                  breakageDeposit: '',
                  notes: '',
                });
                setStructureModal({ mode: 'create', item: null });
              }}
              className="campus-btn-primary"
            >
              <Plus className="h-4 w-4" />
              <span>{t('fees.addStructure')}</span>
            </button>
          </div>

          {structures.length === 0 ? (
            <EmptyState message={t('fees.emptyStructures')} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {structures.map((st) => (
                <div key={st._id} className="campus-card p-5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900">
                      {st.academicYear} • {st.level} ({st.roomType})
                    </h4>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setStructureForm({
                            academicYear: st.academicYear,
                            level: st.level,
                            roomType: st.roomType,
                            hostelFee: st.hostelFee,
                            breakageDeposit: st.breakageDeposit,
                            notes: st.notes || '',
                          });
                          setStructureModal({ mode: 'edit', item: st });
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteStructure(st)}
                        className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-700">
                    {t('fees.hostelFeeLabel')}: <strong>₹{st.hostelFee}</strong> •{' '}
                    {t('fees.breakageDepositLabel')}: <strong>₹{st.breakageDeposit}</strong>
                  </p>
                  {st.notes && <p className="text-slate-500">{st.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Structure Modal */}
      {structureModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {structureModal.mode === 'create' ? t('fees.addStructure') : t('fees.editStructure')}
            </h3>
            <form onSubmit={handleSaveStructure} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700">
                    {t('fees.academicYear')}
                  </label>
                  <input
                    type="text"
                    required
                    value={structureForm.academicYear}
                    onChange={(e) =>
                      setStructureForm({ ...structureForm, academicYear: e.target.value })
                    }
                    className="campus-input mt-1"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">{t('fees.level')}</label>
                  <select
                    value={structureForm.level}
                    onChange={(e) => setStructureForm({ ...structureForm, level: e.target.value })}
                    className="campus-input mt-1"
                  >
                    <option value="UG">UG</option>
                    <option value="PG">PG</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700">{t('fees.roomType')}</label>
                <input
                  type="text"
                  required
                  value={structureForm.roomType}
                  onChange={(e) => setStructureForm({ ...structureForm, roomType: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700">
                    {t('fees.hostelFeeLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={structureForm.hostelFee}
                    onChange={(e) =>
                      setStructureForm({ ...structureForm, hostelFee: e.target.value })
                    }
                    className="campus-input mt-1"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">
                    {t('fees.breakageDepositLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={structureForm.breakageDeposit}
                    onChange={(e) =>
                      setStructureForm({ ...structureForm, breakageDeposit: e.target.value })
                    }
                    className="campus-input mt-1"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700">{t('fees.notes')}</label>
                <input
                  type="text"
                  value={structureForm.notes}
                  onChange={(e) => setStructureForm({ ...structureForm, notes: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStructureModal(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button type="submit" disabled={busy} className="campus-btn-primary">
                  {t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
