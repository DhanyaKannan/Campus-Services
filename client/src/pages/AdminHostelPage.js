import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Edit3,
  FileSpreadsheet,
  Link2,
  Link2Off,
  Plus,
  Search,
  Settings,
  Trash2,
  UserCheck,
  UserX,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

const PRIORITIES = ['urgent', 'high', 'medium', 'low'];

export default function AdminHostelPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [tab, setTab] = useState('blocks');

  // Blocks state
  const [blocks, setBlocks] = useState([]);
  const [blocksLoading, setBlocksLoading] = useState(false);
  const [blocksError, setBlocksError] = useState('');
  const [blockModal, setBlockModal] = useState(null); // null | { mode: 'create'|'edit', item }
  const [blockForm, setBlockForm] = useState({
    name: '',
    hostelType: 'boys',
    active: true,
    lat: '',
    lng: '',
    radiusMeters: '',
  });

  // Wardens & Assignments state
  const [assignments, setAssignments] = useState([]);
  const [wardens, setWardens] = useState([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);
  const [assignmentModal, setAssignmentModal] = useState(null);
  const [assignmentForm, setAssignmentForm] = useState({
    wardenId: '',
    hostelType: 'boys',
    blockIds: [],
    levels: ['UG'],
    role: 'primary',
    onLeaveFrom: '',
    onLeaveTo: '',
    delegateToId: '',
  });

  // Allocations & CSV Import state
  const [allocations, setAllocations] = useState([]);
  const [allocPage, setAllocPage] = useState(1);
  const [allocMeta, setAllocMeta] = useState(null);
  const [allocSearch, setAllocSearch] = useState('');
  const [allocTypeFilter, setAllocTypeFilter] = useState('');
  const [allocLevelFilter, setAllocLevelFilter] = useState('');
  const [allocLoading, setAllocLoading] = useState(false);

  const [csvText, setCsvText] = useState('');
  const [csvYear, setCsvYear] = useState('2026-2027');
  const [csvFileName, setCsvFileName] = useState('allocations.csv');
  const [preview, setPreview] = useState(null);
  const [imports, setImports] = useState([]);
  const [csvBusy, setCsvBusy] = useState(false);

  const [linkModalTarget, setLinkModalTarget] = useState(null);
  const [linkEmail, setLinkEmail] = useState('');

  // Settings state
  const [settings, setSettings] = useState(null);
  const [settingsLoading, setSettingsLoading] = useState(false);

  // Mess state
  const [messes, setMesses] = useState([]);
  const [messLoading, setMessLoading] = useState(false);
  const [messModal, setMessModal] = useState(null); // null | { mode: 'create'|'edit', item }
  const [messForm, setMessForm] = useState({
    name: '',
    hostelTypes: ['boys'],
    blockIds: [],
    active: true,
  });

  const [saving, setSaving] = useState(false);

  const loadBlocks = useCallback(async () => {
    setBlocksLoading(true);
    setBlocksError('');
    try {
      const res = await api.get('/hostel/blocks');
      setBlocks(res.data?.data?.blocks || []);
    } catch (err) {
      setBlocksError(getErrorMessage(err));
    } finally {
      setBlocksLoading(false);
    }
  }, []);

  const loadAssignments = useCallback(async () => {
    setAssignmentsLoading(true);
    try {
      const [aRes, uRes, bRes] = await Promise.all([
        api.get('/hostel/warden-assignments'),
        api.get('/admin/users', { params: { role: 'warden', isActive: 'true', limit: 100 } }),
        api.get('/hostel/blocks'),
      ]);
      setAssignments(aRes.data?.data?.assignments || []);
      setWardens(uRes.data?.data?.users || []);
      setBlocks(bRes.data?.data?.blocks || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setAssignmentsLoading(false);
    }
  }, [showToast]);

  const loadAllocations = useCallback(async () => {
    setAllocLoading(true);
    try {
      const params = { page: allocPage, limit: 20 };
      if (allocSearch.trim()) params.search = allocSearch.trim();
      if (allocTypeFilter) params.hostelType = allocTypeFilter;
      if (allocLevelFilter) params.level = allocLevelFilter;

      const [aRes, iRes] = await Promise.all([
        api.get('/hostel/allocations', { params }),
        api.get('/hostel/allocations/imports', { params: { limit: 10 } }),
      ]);
      setAllocations(aRes.data?.data?.allocations || []);
      setAllocMeta(aRes.data?.meta || null);
      setImports(iRes.data?.data?.imports || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setAllocLoading(false);
    }
  }, [allocPage, allocSearch, allocTypeFilter, allocLevelFilter, showToast]);

  const loadSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const res = await api.get('/hostel/settings');
      setSettings(res.data?.data?.settings || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSettingsLoading(false);
    }
  }, [showToast]);

  const loadMesses = useCallback(async () => {
    setMessLoading(true);
    try {
      const [mRes, bRes] = await Promise.all([api.get('/mess'), api.get('/hostel/blocks')]);
      setMesses(mRes.data?.data?.messes || []);
      setBlocks(bRes.data?.data?.blocks || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setMessLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (tab === 'blocks') loadBlocks();
    if (tab === 'wardens') loadAssignments();
    if (tab === 'allocations') loadAllocations();
    if (tab === 'settings') loadSettings();
    if (tab === 'messes') loadMesses();
  }, [tab, loadBlocks, loadAssignments, loadAllocations, loadSettings, loadMesses]);

  /* ---------------- Blocks Handlers ---------------- */
  function openCreateBlock() {
    setBlockForm({ name: '', hostelType: 'boys', active: true, lat: '', lng: '', radiusMeters: '' });
    setBlockModal({ mode: 'create', item: null });
  }

  function openEditBlock(b) {
    setBlockForm({
      name: b.name,
      hostelType: b.hostelType,
      active: b.active,
      lat: b.geofence?.lat ?? '',
      lng: b.geofence?.lng ?? '',
      radiusMeters: b.geofence?.radiusMeters ?? '',
    });
    setBlockModal({ mode: 'edit', item: b });
  }

  async function handleSaveBlock(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: blockForm.name.trim(),
        hostelType: blockForm.hostelType,
        active: blockForm.active,
      };
      if (blockForm.lat !== '' && blockForm.lng !== '' && blockForm.radiusMeters !== '') {
        payload.geofence = {
          lat: Number(blockForm.lat),
          lng: Number(blockForm.lng),
          radiusMeters: Number(blockForm.radiusMeters),
        };
      } else {
        payload.geofence = null;
      }

      if (blockModal.mode === 'create') {
        await api.post('/hostel/blocks', payload);
      } else {
        await api.patch(`/hostel/blocks/${blockModal.item._id}`, payload);
      }
      showToast(t('hostel.blockSaved'), 'success');
      setBlockModal(null);
      loadBlocks();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBlock(b) {
    if (!window.confirm(t('hostel.confirmDeleteBlock'))) return;
    try {
      await api.delete(`/hostel/blocks/${b._id}`);
      showToast(t('hostel.blockDeleted'), 'success');
      loadBlocks();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  /* ---------------- Mess Handlers ---------------- */
  function openCreateMess() {
    setMessForm({ name: '', hostelTypes: ['boys'], blockIds: [], active: true });
    setMessModal({ mode: 'create', item: null });
  }

  function openEditMess(m) {
    setMessForm({
      name: m.name || '',
      hostelTypes: m.hostelTypes || ['boys'],
      blockIds: (m.blockIds || []).map((b) => b._id || b),
      active: m.active !== false,
    });
    setMessModal({ mode: 'edit', item: m });
  }

  async function handleSaveMess(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: messForm.name.trim(),
        hostelTypes: messForm.hostelTypes,
        blockIds: messForm.blockIds,
        active: Boolean(messForm.active),
      };
      if (messModal.mode === 'create') {
        await api.post('/mess', payload);
      } else {
        await api.patch(`/mess/${messModal.item._id}`, payload);
      }
      showToast(t('hostel.messSaved'), 'success');
      setMessModal(null);
      loadMesses();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMess(m) {
    if (!window.confirm(t('hostel.confirmDeleteMess'))) return;
    try {
      await api.delete(`/mess/${m._id}`);
      showToast(t('hostel.messDeleted'), 'success');
      loadMesses();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  /* ---------------- Warden Assignments Handlers ---------------- */
  const filteredBlocksForModal = useMemo(
    () => blocks.filter((b) => b.active && b.hostelType === assignmentForm.hostelType),
    [blocks, assignmentForm.hostelType]
  );

  function openCreateAssignment() {
    setAssignmentForm({
      wardenId: wardens[0]?._id || '',
      hostelType: 'boys',
      blockIds: [],
      levels: ['UG'],
      role: 'primary',
      onLeaveFrom: '',
      onLeaveTo: '',
      delegateToId: '',
    });
    setAssignmentModal({ mode: 'create', item: null });
  }

  function openEditAssignment(a) {
    const firstType = a.blockIds?.[0]?.hostelType || 'boys';
    setAssignmentForm({
      wardenId: a.wardenId?._id || '',
      hostelType: firstType,
      blockIds: (a.blockIds || []).map((b) => b._id),
      levels: a.levels || ['UG'],
      role: a.role || 'primary',
      onLeaveFrom: a.onLeaveFrom ? new Date(a.onLeaveFrom).toISOString().slice(0, 16) : '',
      onLeaveTo: a.onLeaveTo ? new Date(a.onLeaveTo).toISOString().slice(0, 16) : '',
      delegateToId: a.delegateToId?._id || '',
    });
    setAssignmentModal({ mode: 'edit', item: a });
  }

  function toggleAssignmentBlock(id) {
    setAssignmentForm((prev) => {
      const exists = prev.blockIds.includes(id);
      return {
        ...prev,
        blockIds: exists ? prev.blockIds.filter((x) => x !== id) : [...prev.blockIds, id],
      };
    });
  }

  function toggleAssignmentLevel(lvl) {
    setAssignmentForm((prev) => {
      const exists = prev.levels.includes(lvl);
      return {
        ...prev,
        levels: exists ? prev.levels.filter((x) => x !== lvl) : [...prev.levels, lvl],
      };
    });
  }

  async function handleSaveAssignment(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        wardenId: assignmentForm.wardenId,
        blockIds: assignmentForm.blockIds,
        levels: assignmentForm.levels,
        role: assignmentForm.role,
        onLeaveFrom: assignmentForm.onLeaveFrom ? new Date(assignmentForm.onLeaveFrom).toISOString() : null,
        onLeaveTo: assignmentForm.onLeaveTo ? new Date(assignmentForm.onLeaveTo).toISOString() : null,
        delegateToId: assignmentForm.delegateToId || null,
      };

      if (assignmentModal.mode === 'create') {
        await api.post('/hostel/warden-assignments', payload);
      } else {
        await api.patch(`/hostel/warden-assignments/${assignmentModal.item._id}`, payload);
      }
      showToast(t('hostel.assignmentSaved'), 'success');
      setAssignmentModal(null);
      loadAssignments();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAssignment(a) {
    if (!window.confirm(t('hostel.confirmDeleteAssignment'))) return;
    try {
      await api.delete(`/hostel/warden-assignments/${a._id}`);
      showToast(t('hostel.assignmentDeleted'), 'success');
      loadAssignments();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  /* ---------------- CSV & Allocations Handlers ---------------- */
  function handleCsvFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setPreview(null);
    };
    reader.readAsText(file);
  }

  async function handlePreviewCsv() {
    setCsvBusy(true);
    try {
      const res = await api.post('/hostel/allocations/import/preview', {
        csvText,
        academicYear: csvYear.trim(),
        fileName: csvFileName,
      });
      setPreview(res.data?.data?.preview || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleConfirmImport() {
    setCsvBusy(true);
    try {
      const res = await api.post('/hostel/allocations/import/confirm', {
        csvText,
        academicYear: csvYear.trim(),
        fileName: csvFileName,
      });
      const sum = res.data?.data?.summary;
      showToast(
        t('hostel.importSuccess', {
          created: sum?.createdCount || 0,
          updated: sum?.updatedCount || 0,
          linked: sum?.linkedUsersCount || 0,
        }),
        'success'
      );
      setPreview(null);
      setCsvText('');
      loadAllocations();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleManualLink(e) {
    e.preventDefault();
    if (!linkModalTarget) return;
    setSaving(true);
    try {
      await api.post(`/hostel/allocations/${linkModalTarget._id}/link`, {
        email: linkEmail.trim(),
      });
      showToast(t('hostel.allocationLinked'), 'success');
      setLinkModalTarget(null);
      setLinkEmail('');
      loadAllocations();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUnlink(a) {
    try {
      await api.post(`/hostel/allocations/${a._id}/unlink`);
      showToast(t('hostel.allocationUnlinked'), 'success');
      loadAllocations();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleToggleAllocationActive(a) {
    try {
      await api.patch(`/hostel/allocations/${a._id}/active`, { active: !a.active });
      showToast(t('hostel.allocationStatusUpdated'), 'success');
      loadAllocations();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  /* ---------------- Settings Handlers ---------------- */
  function updateSettingField(hostelType, priority, field, value) {
    setSettings((prev) => ({
      ...prev,
      [hostelType]: {
        ...prev[hostelType],
        complaintSla: {
          ...prev[hostelType].complaintSla,
          [priority]: {
            ...prev[hostelType].complaintSla[priority],
            [field]: Number(value),
          },
        },
      },
    }));
  }

  function updateOutPassSettingField(hostelType, field, value) {
    setSettings((prev) => ({
      ...prev,
      [hostelType]: {
        ...prev[hostelType],
        outPass: {
          ...prev[hostelType].outPass,
          [field]: value,
        },
      },
    }));
  }

  function updateOutPassEscalationField(hostelType, field, value) {
    setSettings((prev) => ({
      ...prev,
      [hostelType]: {
        ...prev[hostelType],
        outPass: {
          ...prev[hostelType].outPass,
          approvalEscalationMinutes: {
            ...(prev[hostelType].outPass?.approvalEscalationMinutes || {}),
            [field]: Number(value),
          },
        },
      },
    }));
  }

  async function handleSaveSettings(hostelType) {
    setSaving(true);
    try {
      const op = settings[hostelType].outPass || {};
      const reasonCategories = Array.isArray(op.reasonCategories)
        ? op.reasonCategories
        : String(op.reasonCategories || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

      await api.put(`/hostel/settings/${hostelType}`, {
        complaintSla: settings[hostelType].complaintSla,
        outPass: {
          allowedStart: op.allowedStart,
          allowedEnd: op.allowedEnd,
          maxHoursPerPass: Number(op.maxHoursPerPass),
          maxPassesPerWeek: Number(op.maxPassesPerWeek),
          maxExtensions: Number(op.maxExtensions),
          extensionWindowMinutes: Number(op.extensionWindowMinutes),
          reasonCategories,
          approvalEscalationMinutes: {
            backupAfter: Number(op.approvalEscalationMinutes?.backupAfter || 10),
            adminAfter: Number(op.approvalEscalationMinutes?.adminAfter || 30),
          },
        },
      });
      showToast(t('hostel.settingsSaved'), 'success');
      loadSettings();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  const tabs = [
    { id: 'blocks', label: t('hostel.tabs.blocks'), icon: Building2 },
    { id: 'wardens', label: t('hostel.tabs.wardens'), icon: Users },
    { id: 'allocations', label: t('hostel.tabs.allocations'), icon: FileSpreadsheet },
    { id: 'settings', label: t('hostel.tabs.settings'), icon: Settings },
    { id: 'messes', label: t('hostel.tabsMess'), icon: UtensilsCrossed },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('hostel.adminTitle')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('hostel.adminSubtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="campus-card flex flex-wrap gap-2 p-2">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
                tab === item.id
                  ? 'bg-brand-primary text-white shadow-sm shadow-brand-primary/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-brand-ink'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Hostel Blocks */}
      {tab === 'blocks' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={openCreateBlock} className="campus-btn-primary">
              <Plus className="h-4 w-4" />
              <span>{t('hostel.addBlock')}</span>
            </button>
          </div>

          {blocksLoading ? (
            <LoadingState />
          ) : blocksError ? (
            <ErrorState message={blocksError} onRetry={loadBlocks} />
          ) : blocks.length === 0 ? (
            <EmptyState message={t('hostel.emptyBlocks')} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {blocks.map((b) => (
                <div key={b._id} className="campus-card flex flex-col justify-between gap-3 p-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          b.hostelType === 'boys'
                            ? 'bg-info/15 text-info'
                            : 'bg-pink-100 text-pink-800'
                        }`}
                      >
                        {t(`hostel.${b.hostelType}`)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          b.active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {b.active ? t('hostel.active') : t('hostel.inactive')}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-slate-900">{b.name}</h3>
                    {b.geofence && (
                      <p className="mt-1 text-xs text-slate-500">
                        Geofence: {b.geofence.lat}, {b.geofence.lng} ({b.geofence.radiusMeters}m)
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditBlock(b)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t('app.edit')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBlock(b)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('app.delete')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Warden Assignments */}
      {tab === 'wardens' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={openCreateAssignment} className="campus-btn-primary">
              <Plus className="h-4 w-4" />
              <span>{t('hostel.addAssignment')}</span>
            </button>
          </div>

          {assignmentsLoading ? (
            <LoadingState />
          ) : assignments.length === 0 ? (
            <EmptyState message={t('hostel.emptyAssignments')} />
          ) : (
            <div className="space-y-3">
              {assignments.map((a) => (
                <div
                  key={a._id}
                  className="campus-card flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {a.wardenId?.name || 'Warden'}
                      </h3>
                      <span className="rounded-md bg-brand-primarySoft px-2 py-0.5 text-xs font-semibold text-brand-primaryDark">
                        {t(`hostel.${a.role}`)}
                      </span>
                      {(a.levels || []).map((lvl) => (
                        <span
                          key={lvl}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700"
                        >
                          {lvl}
                        </span>
                      ))}
                      {a.isCurrentlyOnLeave && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          {t('hostel.onLeaveActive')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {t('hostel.blocks')}:{' '}
                      {(a.blockIds || []).map((b) => `${b.name} (${b.hostelType})`).join(', ')}
                    </p>
                    {a.onLeaveFrom && a.onLeaveTo && (
                      <p className="text-xs text-amber-800">
                        {t('hostel.leaveWindow')}: {formatIST(a.onLeaveFrom)} →{' '}
                        {formatIST(a.onLeaveTo)}
                        {a.delegateToId?.name
                          ? ` • ${t('hostel.delegate')}: ${a.delegateToId.name}`
                          : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditAssignment(a)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t('app.edit')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAssignment(a)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('app.delete')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Allocations & CSV Import */}
      {tab === 'allocations' && (
        <div className="space-y-6">
          {/* CSV Import Card */}
          <section className="campus-card space-y-4 p-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">{t('hostel.csvImportTitle')}</h3>
              <p className="mt-0.5 text-xs text-slate-500">{t('hostel.csvHint')}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.academicYear')}
                </label>
                <input
                  type="text"
                  value={csvYear}
                  onChange={(e) => setCsvYear(e.target.value)}
                  className="campus-input mt-1"
                  placeholder="2026-2027"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.csvFileLabel')}
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileUpload}
                  className="mt-2 block w-full text-xs text-slate-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('hostel.csvPasteLabel')}
              </label>
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setPreview(null);
                }}
                placeholder="rollNumber,name,level,course,hostelType,blockName,roomNumber,roomType,academicYear"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-brand-surface/70 p-3 font-mono text-xs outline-none focus:border-brand-primary focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={csvBusy || !csvText.trim()}
                onClick={handlePreviewCsv}
                className="min-h-[44px] rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-4 text-sm font-semibold text-brand-primaryDark hover:bg-brand-primary/15 disabled:opacity-50"
              >
                {t('hostel.previewCsv')}
              </button>
              <button
                type="button"
                disabled={csvBusy || !preview || preview.errors.length > 0}
                onClick={handleConfirmImport}
                className="campus-btn-primary"
              >
                {t('hostel.confirmImport')}
              </button>
            </div>

            {preview && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <p className="font-bold text-slate-900">
                  {t('hostel.previewSummary', {
                    total: preview.summary.totalRows,
                    valid: preview.summary.validCount,
                    errors: preview.summary.errorCount,
                    create: preview.summary.toCreate,
                    update: preview.summary.toUpdate,
                  })}
                </p>

                {preview.errors.length > 0 && (
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
                    {preview.errors.map((err, i) => (
                      <p key={`${err.row}-${i}`}>
                        Row {err.row} ({err.rollNumber || '-'}): {err.message}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Search & Filter Allocations */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={allocSearch}
                onChange={(e) => {
                  setAllocSearch(e.target.value);
                  setAllocPage(1);
                }}
                placeholder={t('hostel.searchAllocationsPlaceholder')}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <select
              value={allocTypeFilter}
              onChange={(e) => {
                setAllocTypeFilter(e.target.value);
                setAllocPage(1);
              }}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">
                {t('hostel.hostelType')}: {t('app.all')}
              </option>
              <option value="boys">{t('hostel.boys')}</option>
              <option value="girls">{t('hostel.girls')}</option>
            </select>

            <select
              value={allocLevelFilter}
              onChange={(e) => {
                setAllocLevelFilter(e.target.value);
                setAllocPage(1);
              }}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">
                {t('hostel.level')}: {t('app.all')}
              </option>
              <option value="UG">{t('hostel.ug')}</option>
              <option value="PG">{t('hostel.pg')}</option>
            </select>
          </div>

          {allocLoading ? (
            <LoadingState />
          ) : allocations.length === 0 ? (
            <EmptyState message={t('hostel.emptyAllocations')} />
          ) : (
            <div className="space-y-3">
              {allocations.map((a) => (
                <div
                  key={a._id}
                  className="campus-card flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                        {a.rollNumber}
                      </span>
                      <h4 className="text-base font-bold text-slate-900">{a.name}</h4>
                      <span className="rounded-md bg-brand-primarySoft px-2 py-0.5 text-xs font-semibold text-brand-primaryDark">
                        {a.level}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {t(`hostel.${a.hostelType}`)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          a.active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {a.active ? t('hostel.active') : t('hostel.inactive')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {a.blockId?.name || '-'} • {t('hostel.roomNumber')} {a.roomNumber} (
                      {a.roomType}) • {a.academicYear}
                      {a.course ? ` • ${a.course}` : ''}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t('hostel.linkedStudent')}:{' '}
                      {a.userId ? `${a.userId.name} (${a.userId.email})` : t('hostel.unlinked')}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!a.userId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setLinkModalTarget(a);
                          setLinkEmail('');
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-3 text-xs font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>{t('hostel.linkStudent')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUnlink(a)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Link2Off className="h-3.5 w-3.5" />
                        <span>{t('hostel.unlinkStudent')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleAllocationActive(a)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        a.active
                          ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      {a.active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                      <span>{a.active ? t('hostel.deactivate') : t('hostel.activate')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Pagination meta={allocMeta} onPageChange={setAllocPage} />

          {/* Import History */}
          <section className="campus-card p-5">
            <h3 className="text-sm font-bold text-slate-900">{t('hostel.importHistory')}</h3>
            {imports.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">{t('hostel.emptyImports')}</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 text-xs">
                {imports.map((imp) => (
                  <div key={imp._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {imp.fileName} ({imp.academicYear})
                      </p>
                      <p className="text-slate-500">
                        {imp.importedBy?.name || 'Admin'} • {formatIST(imp.createdAt)}
                      </p>
                    </div>
                    <p className="font-semibold text-slate-700">
                      +{imp.createdCount} / ~{imp.updatedCount} (Linked: {imp.linkedUsersCount})
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: SLA Settings */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {settingsLoading || !settings ? (
            <LoadingState />
          ) : (
            ['boys', 'girls'].map((ht) => {
              const cfg = settings[ht];
              return (
                <section key={ht} className="campus-card space-y-4 p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">{t(`hostel.${ht}`)}</h3>
                    {cfg.isDefault && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                        {t('hostel.usingDefaults')}
                      </span>
                    )}
                  </div>

                  <div className="space-y-3">
                    {PRIORITIES.map((prio) => (
                      <div
                        key={prio}
                        className="grid grid-cols-3 items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3"
                      >
                        <span className="text-xs font-bold uppercase text-slate-800">
                          {t(`complaints.priorities.${prio}`)}
                        </span>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500">
                            {t('hostel.ackMinutes')}
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={cfg.complaintSla[prio].ackMinutes}
                            onChange={(e) =>
                              updateSettingField(ht, prio, 'ackMinutes', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500">
                            {t('hostel.resolveHours')}
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={cfg.complaintSla[prio].resolveHours}
                            onChange={(e) =>
                              updateSettingField(ht, prio, 'resolveHours', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Out Pass Rules & Curfew */}
                  {cfg.outPass && (
                    <div className="space-y-3 border-t border-slate-200 pt-4">
                      <h4 className="text-sm font-bold text-slate-900">
                        {t('hostel.outPassSettingsTitle')}
                      </h4>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.allowedStart')}
                          </label>
                          <input
                            type="time"
                            value={cfg.outPass.allowedStart}
                            onChange={(e) =>
                              updateOutPassSettingField(ht, 'allowedStart', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.allowedEnd')}
                          </label>
                          <input
                            type="time"
                            value={cfg.outPass.allowedEnd}
                            onChange={(e) =>
                              updateOutPassSettingField(ht, 'allowedEnd', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.maxHoursPerPass')}
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={cfg.outPass.maxHoursPerPass}
                            onChange={(e) =>
                              updateOutPassSettingField(ht, 'maxHoursPerPass', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.maxPassesPerWeek')}
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={cfg.outPass.maxPassesPerWeek}
                            onChange={(e) =>
                              updateOutPassSettingField(ht, 'maxPassesPerWeek', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.maxExtensions')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={cfg.outPass.maxExtensions}
                            onChange={(e) =>
                              updateOutPassSettingField(ht, 'maxExtensions', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.extensionWindowMinutes')}
                          </label>
                          <input
                            type="number"
                            min={5}
                            value={cfg.outPass.extensionWindowMinutes}
                            onChange={(e) =>
                              updateOutPassSettingField(ht, 'extensionWindowMinutes', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.backupEscalationMinutes')}
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={cfg.outPass.approvalEscalationMinutes?.backupAfter ?? 10}
                            onChange={(e) =>
                              updateOutPassEscalationField(ht, 'backupAfter', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600">
                            {t('hostel.adminEscalationMinutes')}
                          </label>
                          <input
                            type="number"
                            min={2}
                            value={cfg.outPass.approvalEscalationMinutes?.adminAfter ?? 30}
                            onChange={(e) =>
                              updateOutPassEscalationField(ht, 'adminAfter', e.target.value)
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                      </div>
                      <div className="text-xs">
                        <label className="block font-medium text-slate-600">
                          {t('hostel.reasonCategoriesLabel')}
                        </label>
                        <input
                          type="text"
                          value={
                            Array.isArray(cfg.outPass.reasonCategories)
                              ? cfg.outPass.reasonCategories.join(', ')
                              : cfg.outPass.reasonCategories || ''
                          }
                          onChange={(e) =>
                            updateOutPassSettingField(ht, 'reasonCategories', e.target.value)
                          }
                          className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveSettings(ht)}
                    className="campus-btn-primary w-full"
                  >
                    {t('app.save')}
                  </button>
                </section>
              );
            })
          )}
        </div>
      )}

      {/* TAB 5: Messes */}
      {tab === 'messes' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={openCreateMess} className="campus-btn-primary">
              <Plus className="h-4 w-4" />
              <span>{t('hostel.addMess')}</span>
            </button>
          </div>

          {messLoading ? (
            <LoadingState />
          ) : messes.length === 0 ? (
            <EmptyState message={t('hostel.emptyMesses')} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {messes.map((m) => (
                <div key={m._id} className="campus-card flex flex-col justify-between gap-3 p-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900">{m.name}</h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          m.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {m.active ? t('hostel.active') : t('hostel.inactive')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {(m.hostelTypes || []).map((ht) => t(`hostel.${ht}`)).join(', ')}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(m.blockIds || []).map((b) => (
                        <span
                          key={b._id || b}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                        >
                          {b.name || b}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditMess(m)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t('app.edit')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMess(m)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('app.delete')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Block Modal */}
      {blockModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {blockModal.mode === 'create' ? t('hostel.addBlock') : t('hostel.editBlock')}
            </h3>
            <form onSubmit={handleSaveBlock} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.blockName')}
                </label>
                <input
                  type="text"
                  required
                  value={blockForm.name}
                  onChange={(e) => setBlockForm({ ...blockForm, name: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('hostel.hostelType')}
                  </label>
                  <select
                    value={blockForm.hostelType}
                    onChange={(e) => setBlockForm({ ...blockForm, hostelType: e.target.value })}
                    className="campus-input mt-1"
                  >
                    <option value="boys">{t('hostel.boys')}</option>
                    <option value="girls">{t('hostel.girls')}</option>
                  </select>
                </div>
                <label className="flex items-end gap-2 pb-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={blockForm.active}
                    onChange={(e) => setBlockForm({ ...blockForm, active: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
                  />
                  <span>{t('hostel.active')}</span>
                </label>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-600">{t('hostel.geofenceOptional')}</p>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="any"
                    placeholder={t('hostel.lat')}
                    value={blockForm.lat}
                    onChange={(e) => setBlockForm({ ...blockForm, lat: e.target.value })}
                    className="campus-input text-xs"
                  />
                  <input
                    type="number"
                    step="any"
                    placeholder={t('hostel.lng')}
                    value={blockForm.lng}
                    onChange={(e) => setBlockForm({ ...blockForm, lng: e.target.value })}
                    className="campus-input text-xs"
                  />
                  <input
                    type="number"
                    placeholder={t('hostel.radiusMeters')}
                    value={blockForm.radiusMeters}
                    onChange={(e) => setBlockForm({ ...blockForm, radiusMeters: e.target.value })}
                    className="campus-input text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBlockModal(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button type="submit" disabled={saving} className="campus-btn-primary">
                  {t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assignment Modal */}
      {assignmentModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {assignmentModal.mode === 'create'
                ? t('hostel.addAssignment')
                : t('hostel.editAssignment')}
            </h3>
            <form onSubmit={handleSaveAssignment} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.warden')}
                </label>
                <select
                  required
                  value={assignmentForm.wardenId}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, wardenId: e.target.value })}
                  className="campus-input mt-1"
                >
                  <option value="">{t('hostel.selectWarden')}</option>
                  {wardens.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name} ({w.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('hostel.hostelType')}
                  </label>
                  <select
                    value={assignmentForm.hostelType}
                    onChange={(e) =>
                      setAssignmentForm({
                        ...assignmentForm,
                        hostelType: e.target.value,
                        blockIds: [],
                      })
                    }
                    className="campus-input mt-1"
                  >
                    <option value="boys">{t('hostel.boys')}</option>
                    <option value="girls">{t('hostel.girls')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('hostel.role')}
                  </label>
                  <select
                    value={assignmentForm.role}
                    onChange={(e) => setAssignmentForm({ ...assignmentForm, role: e.target.value })}
                    className="campus-input mt-1"
                  >
                    <option value="primary">{t('hostel.primary')}</option>
                    <option value="backup">{t('hostel.backup')}</option>
                  </select>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700">{t('hostel.blocks')}</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {filteredBlocksForModal.map((b) => (
                    <label
                      key={b._id}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={assignmentForm.blockIds.includes(b._id)}
                        onChange={() => toggleAssignmentBlock(b._id)}
                      />
                      <span>{b.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700">{t('hostel.levels')}</p>
                <div className="mt-1.5 flex gap-3">
                  {['UG', 'PG'].map((lvl) => (
                    <label
                      key={lvl}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={assignmentForm.levels.includes(lvl)}
                        onChange={() => toggleAssignmentLevel(lvl)}
                      />
                      <span>{lvl}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('hostel.leaveFrom')}
                  </label>
                  <input
                    type="datetime-local"
                    value={assignmentForm.onLeaveFrom}
                    onChange={(e) =>
                      setAssignmentForm({ ...assignmentForm, onLeaveFrom: e.target.value })
                    }
                    className="campus-input mt-1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('hostel.leaveTo')}
                  </label>
                  <input
                    type="datetime-local"
                    value={assignmentForm.onLeaveTo}
                    onChange={(e) =>
                      setAssignmentForm({ ...assignmentForm, onLeaveTo: e.target.value })
                    }
                    className="campus-input mt-1"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.delegateTo')}
                </label>
                <select
                  value={assignmentForm.delegateToId}
                  onChange={(e) =>
                    setAssignmentForm({ ...assignmentForm, delegateToId: e.target.value })
                  }
                  className="campus-input mt-1"
                >
                  <option value="">{t('hostel.noDelegate')}</option>
                  {wardens
                    .filter((w) => w._id !== assignmentForm.wardenId)
                    .map((w) => (
                      <option key={w._id} value={w._id}>
                        {w.name} ({w.email})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignmentModal(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    !assignmentForm.wardenId ||
                    assignmentForm.blockIds.length === 0 ||
                    assignmentForm.levels.length === 0
                  }
                  className="campus-btn-primary"
                >
                  {t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Link Modal */}
      {linkModalTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('hostel.linkStudent')}</h3>
            <p className="mt-1 text-xs text-slate-600">
              {linkModalTarget.rollNumber} — {linkModalTarget.name}
            </p>
            <form onSubmit={handleManualLink} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.studentEmail')}
                </label>
                <input
                  type="email"
                  required
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  placeholder="student@college.edu"
                  className="campus-input mt-1"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLinkModalTarget(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button type="submit" disabled={saving} className="campus-btn-primary">
                  {t('hostel.linkStudent')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mess Modal */}
      {messModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {messModal.mode === 'create' ? t('hostel.addMess') : t('hostel.editMess')}
            </h3>
            <form onSubmit={handleSaveMess} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.messName')}
                </label>
                <input
                  type="text"
                  required
                  value={messForm.name}
                  onChange={(e) => setMessForm({ ...messForm, name: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.hostelType')}
                </label>
                <div className="mt-1.5 flex gap-4">
                  {['boys', 'girls'].map((ht) => (
                    <label key={ht} className="flex items-center gap-1.5 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={messForm.hostelTypes.includes(ht)}
                        onChange={(e) => {
                          const nextTypes = e.target.checked
                            ? [...messForm.hostelTypes, ht]
                            : messForm.hostelTypes.filter((x) => x !== ht);
                          setMessForm({ ...messForm, hostelTypes: nextTypes });
                        }}
                      />
                      <span>{t(`hostel.${ht}`)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('hostel.blocks')}
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                  {blocks
                    .filter((b) => b.active && messForm.hostelTypes.includes(b.hostelType))
                    .map((b) => (
                      <label
                        key={b._id}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={messForm.blockIds.includes(b._id)}
                          onChange={(e) => {
                            const nextIds = e.target.checked
                              ? [...messForm.blockIds, b._id]
                              : messForm.blockIds.filter((x) => x !== b._id);
                            setMessForm({ ...messForm, blockIds: nextIds });
                          }}
                        />
                        <span>{b.name}</span>
                      </label>
                    ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={messForm.active}
                  onChange={(e) => setMessForm({ ...messForm, active: e.target.checked })}
                />
                <span>{t('hostel.active')}</span>
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMessModal(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving || messForm.hostelTypes.length === 0}
                  className="campus-btn-primary"
                >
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
