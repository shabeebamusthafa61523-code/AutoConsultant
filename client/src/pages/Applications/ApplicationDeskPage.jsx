import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import MainLayout from '../../layouts/MainLayout';
import Navbar from '../../components/Navbar';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { getApplicationDeskData, saveApplicationDeskReview } from '../../services/applicationService';
import { useAuth } from '../../context/AuthContext';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Filter,
  Layers,
  Play,
  RefreshCw,
  Search,
  SkipForward,
  X
} from 'lucide-react';

const STAGES = [
  ['New Application', 'Application received; documentation not yet started.'],
  ['Waiting for LL Slot Booking', 'Documentation / application ready; waiting for LL slot.'],
  ['LL Slot Booked', 'Record confirmed LL slot date.'],
  ['LL Passed / Failed', 'Specify LL result; if failed, schedule LL retest.'],
  ['Final Test Date Waiting', 'LL passed; waiting for final driving test date.'],
  ['Final Test Slot Booked', 'Confirmed final test date required.'],
  ['Passed', 'Final test passed; licence / fee follow-up.'],
  ['Failed and Retest', 'Final test failed; record component / retest action.'],
  ['Fee Management', 'Fee collection / payment reconciliation.'],
  ['Completed', 'Service, licence if applicable, and settlement confirmed.'],
  ['Post Licence Training', 'Existing licence holder; additional training.']
];

const PENDING = 'Verification Pending';
const ARCHIVED = 'Archived / Removed';
const CONTACT = 'Contact only / No application';
const ALL_STAGE_NAMES = [...STAGES.map((s) => s[0]), PENDING, ARCHIVED, CONTACT];

const PAGE_SIZE = 25;

const toDateInput = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const stageOf = (record) => (ALL_STAGE_NAMES.includes(record?.workflowStage) ? record.workflowStage : PENDING);
const isVerified = (record) => record?.workflowVerification === 'Verified' && stageOf(record) !== PENDING;

const formatFee = (n) => {
  if (n === null || n === undefined || n === '') return 'Not supplied';
  return `₹${Number(n).toLocaleString('en-IN')}`;
};

const normalizePhone = (v) => String(v || '').replace(/[\s()-]/g, '');
const getPhone = (s) => s?.primaryMobile || s?.phone || '';
const phoneKey = (v) => {
  const n = normalizePhone(v);
  return /^\+91\d{10}$/.test(n) ? n.slice(3) : n;
};
const validMobile = (v) => !v || /^(?:\+\d{7,15}|\d{10})$/.test(v);

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

const stageAccentClass = (stageName) => {
  if (stageName === PENDING) return 'border-t-amber-500';
  if (stageName === ARCHIVED || stageName === CONTACT) return 'border-t-slate-400';
  if (stageName === 'Failed and Retest') return 'border-t-red-600';
  if (stageName === 'Completed' || stageName === 'Passed') return 'border-t-emerald-600';
  return 'border-t-indigo-600';
};

const ApplicationDeskPage = () => {
  const { canAction } = useAuth();
  const [students, setStudents] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [view, setView] = useState('all'); // 'all' | 'apps' | 'profiles' | 'students'
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');
  const [page, setPage] = useState(0);

  const [toast, setToast] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [currentItem, setCurrentItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    name: '',
    mobile: '',
    course: '',
    service: '',
    editStage: PENDING,
    result: 'Not recorded',
    feeStatus: '',
    llDate: '',
    llIssue: '',
    llExpiry: '',
    finalDate: '',
    nextAction: '',
    nextDate: '',
    reviewNote: '',
    confirmed: false,
    createApp: false
  });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const fetchDeskData = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getApplicationDeskData();
      const payload = res?.data || res;
      setStudents(payload?.students || []);
      setApplications(payload?.applications || []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load Application Desk data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeskData();
  }, []);

  // Build unified work items & student directory
  const deskData = useMemo(() => {
    const sm = new Map(students.map((s) => [String(s._id), s]));
    const am = new Map();
    for (const a of applications) {
      const sid = String(a.student);
      if (!am.has(sid)) am.set(sid, []);
      am.get(sid).push(a);
    }

    const items = [];
    for (const a of applications) {
      const s = sm.get(String(a.student));
      if (!s) continue;
      items.push({
        key: `a:${a._id}`,
        s,
        r: a,
        a,
        kind: 'Application',
        links: am.get(String(s._id)) || [],
        dir: false
      });
    }
    for (const s of students) {
      if (!am.has(String(s._id))) {
        items.push({
          key: `s:${s._id}`,
          s,
          r: s,
          a: null,
          kind: 'Profile only',
          links: [],
          dir: false
        });
      }
    }

    const directory = students.map((s) => {
      const links = am.get(String(s._id)) || [];
      const a = links.length === 1 ? links[0] : null;
      return {
        key: links.length === 1 ? `a:${a._id}` : `s:${s._id}`,
        s,
        r: a || s,
        a,
        kind: links.length ? `${links.length} application(s)` : 'Profile only',
        links,
        dir: true
      };
    });

    // Phone duplicate lookup
    const phoneCounts = new Map();
    for (const s of students) {
      const pk = phoneKey(getPhone(s));
      if (pk) phoneCounts.set(pk, (phoneCounts.get(pk) || 0) + 1);
    }

    return { sm, am, items, directory, phoneCounts };
  }, [students, applications]);

  const stats = useMemo(() => {
    const { items } = deskData;
    const total = items.length;
    const done = items.filter((x) => isVerified(x.r)).length;
    const unlinked = items.filter((x) => !x.a).length;
    const unclassified = items.filter((x) => stageOf(x.r) === PENDING).length;
    const pct = total ? Math.round((100 * done) / total) : 100;

    const counts = Object.fromEntries(ALL_STAGE_NAMES.map((n) => [n, 0]));
    const appCounts = Object.fromEntries(ALL_STAGE_NAMES.map((n) => [n, 0]));
    for (const x of items) {
      const st = stageOf(x.r);
      counts[st] = (counts[st] || 0) + 1;
      if (x.a) appCounts[st] = (appCounts[st] || 0) + 1;
    }

    return { total, done, unlinked, unclassified, pct, counts, appCounts };
  }, [deskData]);

  const rowReviewed = (item) =>
    item.dir && item.links.length > 1 ? item.links.every(isVerified) : isVerified(item.r);

  const itemNextDate = (item) =>
    toDateInput(item.a ? item.a.nextActionDueDate : item.s.followUpDate);

  const filteredList = useMemo(() => {
    const base =
      view === 'students'
        ? deskData.directory
        : deskData.items.filter((x) => view === 'all' || (view === 'apps' ? Boolean(x.a) : !x.a));

    const q = search.trim().toLowerCase();

    const filtered = base.filter((item) => {
      const { s, r, a } = item;
      const hay = [
        s.fullName,
        getPhone(s),
        s.studentId,
        a?.applicationId,
        s.notes,
        JSON.stringify(s.flags || []),
        JSON.stringify(r.flags || [])
      ]
        .join(' ')
        .toLowerCase();

      if (q && !hay.includes(q)) return false;
      if (
        stageFilter !== 'all' &&
        stageOf(r) !== stageFilter &&
        !(item.dir && item.links.some((x) => stageOf(x) === stageFilter))
      ) {
        return false;
      }

      const rev = rowReviewed(item);
      if (reviewFilter === 'pending' && rev) return false;
      if (reviewFilter === 'reviewed' && !rev) return false;
      if (
        reviewFilter === 'missing' &&
        getPhone(s) &&
        !/^candidate\b/i.test(s.fullName || '') &&
        s.fullName
      ) {
        return false;
      }
      if (reviewFilter === 'duplicate') {
        const pk = phoneKey(getPhone(s));
        const hasFlag = /duplicate|shared mobile|shared number|same mobile/i.test(
          JSON.stringify([s.flags, r.flags, s.notes])
        );
        const hasDupPhone = pk && (deskData.phoneCounts.get(pk) || 0) > 1;
        if (!hasFlag && !hasDupPhone) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const nameCmp = String(a.s.fullName || '').localeCompare(String(b.s.fullName || ''));
      if (sortBy === 'name') return nameCmp;
      if (sortBy === 'stage') {
        return (
          ALL_STAGE_NAMES.indexOf(stageOf(a.r)) - ALL_STAGE_NAMES.indexOf(stageOf(b.r)) || nameCmp
        );
      }
      if (sortBy === 'date') {
        return (itemNextDate(a) || '9999').localeCompare(itemNextDate(b) || '9999') || nameCmp;
      }
      return (
        Number(rowReviewed(a)) - Number(rowReviewed(b)) ||
        Number(stageOf(b.r) === PENDING) - Number(stageOf(a.r) === PENDING) ||
        nameCmp
      );
    });

    return { baseTotal: base.length, visible: filtered };
  }, [deskData, view, search, stageFilter, reviewFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredList.visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filteredList.visible.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const openItem = (itemOrKey) => {
    const key = typeof itemOrKey === 'string' ? itemOrKey : itemOrKey?.key;
    let item = deskData.items.find((x) => x.key === key);

    if (!item && key?.startsWith('s:')) {
      const s = deskData.sm.get(key.slice(2));
      const links = deskData.am.get(String(s?._id)) || [];
      if (links.length) {
        setView('apps');
        setSearch(s.studentId || '');
        setStageFilter('all');
        setReviewFilter('all');
        setPage(0);
        showToast('Multiple applications found for this student. Select one to review.');
        return;
      }
    }

    if (!item) return;

    const { s, r, a, links } = item;
    const singleOrNone = !a || links.length <= 1;

    setCurrentItem(item);
    setFormError('');
    setForm({
      name: s.fullName || '',
      mobile: getPhone(s),
      course: (a ? a.coursePackage : s.coursePackage) || s.vehicleType || '',
      service: (a ? a.serviceType : s.licenceServiceType) || s.licenceServiceType || '',
      editStage: stageOf(r),
      result: r.workflowResult || 'Not recorded',
      feeStatus: r.workflowFeeStatus || '',
      llDate: toDateInput(a ? a.learnerLicence?.llTestDate : s.llTestDate) || (singleOrNone ? toDateInput(s.llTestDate) : ''),
      llIssue: toDateInput(s.learnerLicence?.issueDate),
      llExpiry: toDateInput(s.learnerLicence?.expiryDate),
      finalDate:
        toDateInput(a ? a.drivingTest?.drivingTestDate : s.finalTestDate || s.testDate) ||
        (singleOrNone ? toDateInput(s.finalTestDate || s.testDate) : ''),
      nextAction: r.workflowNextAction || r.nextAction || '',
      nextDate: toDateInput(a ? a.nextActionDueDate : s.followUpDate),
      reviewNote: r.workflowReviewNote || '',
      confirmed: isVerified(r),
      createApp: false
    });
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setCurrentItem(null);
    setFormError('');
  };

  const stageHelpText = useMemo(() => {
    const idx = ALL_STAGE_NAMES.indexOf(form.editStage);
    if (idx >= 0 && idx < 11) return STAGES[idx][1];
    if (form.editStage === PENDING) return 'Status / identity not yet established. Keep pending.';
    if (form.editStage === CONTACT) return 'Confirmed contact only; no actual application. Keep in directory.';
    return 'Historical / removed record. Preserve for audit.';
  }, [form.editStage]);

  const handleSave = async (advanceNext = false) => {
    if (!currentItem) return;
    const { s, a } = currentItem;

    const trimmedName = form.name.trim();
    const cleanMobile = normalizePhone(form.mobile.trim());
    const stage = form.editStage;
    const confirmed = form.confirmed;
    const note = form.reviewNote.trim();
    const result = form.result.trim();
    const create = !a && form.createApp;

    if (!trimmedName) {
      setFormError('Name is required. Short name is accepted.');
      return;
    }
    if (!validMobile(cleanMobile) && cleanMobile !== String(getPhone(s))) {
      setFormError('Enter a 10-digit Indian mobile or international +country code.');
      return;
    }
    if (a && stage === CONTACT) {
      setFormError('A linked application exists. Use the appropriate workflow stage or archive after verification.');
      return;
    }
    if (confirmed) {
      if (stage === PENDING) {
        setFormError('Select one of the 11 stages, Contact only, or Archived before confirming.');
        return;
      }
      if (!note) {
        setFormError('Verification evidence / remarks is required.');
        return;
      }
      if (stage !== ARCHIVED && stage !== CONTACT && /^candidate\b/i.test(trimmedName)) {
        setFormError('Candidate identity must be resolved first.');
        return;
      }
      if (stage === 'LL Slot Booked' && !form.llDate) {
        setFormError('Confirmed LL slot date required.');
        return;
      }
      if (stage === 'Final Test Slot Booked' && !form.finalDate) {
        setFormError('Confirmed final slot date required.');
        return;
      }
      if (stage === 'LL Passed / Failed' && !/^LL (Passed|Failed)\b/i.test(result)) {
        setFormError('Specify LL Passed or LL Failed.');
        return;
      }
      if (stage === 'Completed' && !['Settled – verified', 'Not applicable'].includes(form.feeStatus)) {
        setFormError('For Completed, verify fee settlement or mark Not applicable.');
        return;
      }
      if (stage === 'Failed and Retest' && !form.nextAction.trim()) {
        setFormError('Retest next action is required.');
        return;
      }
    }
    if (create && (stage === PENDING || stage === ARCHIVED || stage === CONTACT || /^candidate\b/i.test(trimmedName))) {
      setFormError('Resolve identity and select a valid application stage before creating.');
      return;
    }
    if (create && !confirmed) {
      setFormError('Confirm review and provide evidence before creating an application.');
      return;
    }

    if (
      cleanMobile &&
      phoneKey(cleanMobile) !== phoneKey(getPhone(s)) &&
      students.some((x) => String(x._id) !== String(s._id) && phoneKey(getPhone(x)) === phoneKey(cleanMobile))
    ) {
      if (!window.confirm('This mobile is used by another student. Shared number may be valid. Save anyway?')) {
        return;
      }
    }

    const oldOrder = filteredList.visible.map((x) => x.key);
    const currentKey = currentItem.key;

    try {
      setSaving(true);
      setFormError('');
      const res = await saveApplicationDeskReview({
        studentMongoId: s._id,
        applicationMongoId: a?._id || null,
        name: trimmedName,
        mobile: cleanMobile,
        course: form.course.trim(),
        service: form.service.trim(),
        stage,
        result: result || 'Not recorded',
        feeStatus: form.feeStatus,
        llDate: form.llDate,
        llIssue: form.llIssue,
        llExpiry: form.llExpiry,
        finalDate: form.finalDate,
        nextAction: form.nextAction.trim(),
        nextDate: form.nextDate,
        reviewNote: note,
        confirmed,
        createApp: create
      });

      const savedPayload = res?.data || res;
      const updatedStu = savedPayload?.student;
      const updatedApp = savedPayload?.application;

      if (updatedStu) {
        setStudents((prev) => prev.map((st) => (String(st._id) === String(updatedStu._id) ? updatedStu : st)));
      }
      if (updatedApp) {
        setApplications((prev) => {
          const exists = prev.some((ap) => String(ap._id) === String(updatedApp._id));
          return exists
            ? prev.map((ap) => (String(ap._id) === String(updatedApp._id) ? updatedApp : ap))
            : [updatedApp, ...prev];
        });
      }

      closeDrawer();
      showToast(savedPayload?.createdNewApp ? `Created ${updatedApp?.applicationId} & saved.` : 'Saved to MongoDB.');

      if (advanceNext) {
        const oldIdx = oldOrder.indexOf(currentKey);
        const eligible = filteredList.visible.filter(
          (x) => !rowReviewed(x) && x.key !== currentKey && x.key !== `a:${updatedApp?._id}`
        );
        let nx =
          oldOrder
            .slice(oldIdx + 1)
            .map((k) => eligible.find((x) => x.key === k))
            .find(Boolean) || eligible[0];

        if (!nx) {
          nx = deskData.items.find(
            (x) => !isVerified(x.r) && x.key !== currentKey && x.key !== `a:${updatedApp?._id}`
          );
        }
        if (nx) {
          openItem(nx);
        } else {
          showToast('No other pending work items.');
        }
      }
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Failed to save review.');
    } finally {
      setSaving(false);
    }
  };

  const handleSkipPending = () => {
    if (!currentItem) return;
    const idx = filteredList.visible.findIndex((x) => x.key === currentItem.key);
    const nx =
      filteredList.visible
        .slice(idx + 1)
        .find((x) => !rowReviewed(x) && x.key !== currentItem.key && (!x.dir || x.links.length <= 1)) ||
      deskData.items.find((x) => !isVerified(x.r) && x.key !== currentItem.key);

    if (!window.confirm('Skip this record without saving changes?')) return;
    closeDrawer();
    if (nx) openItem(nx);
    else showToast('No other pending item.');
  };

  const handleStartContinue = () => {
    const nx =
      filteredList.visible.find((x) => !rowReviewed(x) && (!x.dir || x.links.length <= 1)) ||
      deskData.items.find((x) => !isVerified(x.r));
    if (nx) openItem(nx);
    else showToast('All work items reviewed!');
  };

  const exportCSV = () => {
    const rows = [
      [
        'Student ID',
        'Name',
        'Mobile',
        'Application ID',
        'Record type',
        'Stage',
        'Verification',
        'Result',
        'Next action',
        'Next date',
        'LL date',
        'Final date',
        'Fee review',
        'Review evidence'
      ],
      ...deskData.items.map(({ s, r, a, kind }) => [
        s.studentId,
        s.fullName,
        getPhone(s),
        a?.applicationId || '',
        kind,
        stageOf(r),
        r.workflowVerification || 'Pending verification',
        r.workflowResult || '',
        r.workflowNextAction || r.nextAction || '',
        toDateInput(a ? a.nextActionDueDate : s.followUpDate),
        toDateInput(a ? a.learnerLicence?.llTestDate : s.llTestDate),
        toDateInput(a ? a.drivingTest?.drivingTestDate : s.finalTestDate || s.testDate),
        r.workflowFeeStatus || '',
        r.workflowReviewNote || ''
      ])
    ];
    const blob = new Blob([`\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`], {
      type: 'text/csv;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BENZ_ONE_WORKFLOW_REVIEW_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Full review CSV exported.');
  };

  const exportJSON = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      summary: stats,
      students,
      applications
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BENZ_ONE_DESK_SNAPSHOT_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('JSON snapshot exported.');
  };

  return (
    <MainLayout>
      <Navbar title="Application Desk · BENZ ONE" />

      <div className="p-4 sm:p-6 space-y-5 max-w-[1550px] mx-auto">
        {loading && students.length === 0 ? (
          <div className="py-20">
            <LoadingSpinner size="lg" text="Loading Application Desk workspace..." />
          </div>
        ) : error ? (
          <ErrorMessage message={error} onRetry={fetchDeskData} />
        ) : (
          <>
            {/* Top Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                onClick={fetchDeskData}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5"
              >
                <RefreshCw size={14} /> Refresh
              </button>
              <button
                onClick={exportCSV}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5"
              >
                <Download size={14} /> Review CSV
              </button>
              <button
                onClick={exportJSON}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5"
              >
                <Download size={14} /> JSON Snapshot
              </button>
            </div>

            {/* 5 KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                ['Student profiles', students.length],
                ['Applications', applications.length],
                ['Profile only', stats.unlinked],
                ['Reviewed work items', `${stats.done}/${stats.total}`],
                ['Unclassified', stats.unclassified]
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-xs"
                >
                  <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {value}
                  </div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                    {label}
                  </div>
                </div>
              ))}
            </div>

            {/* 14-Tile Stage Board */}
            <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Layers size={18} className="text-indigo-600" />
                    Application Workflow Board
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setStageFilter('all');
                      setPage(0);
                    }}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      stageFilter === 'all'
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 ring-1 ring-indigo-500'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    All stages
                  </button>
                  <button
                    onClick={handleStartContinue}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                  >
                    <Play size={14} /> Start / Continue review →
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden mb-1.5">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${stats.pct}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                {stats.done} / {stats.total} work items verified • {stats.total - stats.done} pending • {stats.pct}% complete
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {ALL_STAGE_NAMES.map((stageName, i) => {
                  const totalCount = stats.counts[stageName] || 0;
                  const appsCount = stats.appCounts[stageName] || 0;
                  const profilesCount = totalCount - appsCount;
                  const selected = stageFilter === stageName;

                  return (
                    <button
                      key={stageName}
                      onClick={() => {
                        setStageFilter(stageName);
                        setView('all');
                        setPage(0);
                      }}
                      className={`text-left p-3 rounded-xl border border-slate-200 dark:border-slate-700 border-t-4 ${stageAccentClass(
                        stageName
                      )} transition flex flex-col justify-between min-h-[82px] ${
                        selected
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40 ring-2 ring-indigo-600'
                          : 'bg-slate-50/40 dark:bg-slate-900/30 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                      }`}
                    >
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug">
                        {i < 11 ? `${String(i + 1).padStart(2, '0')} · ` : ''}
                        {stageName}
                      </span>
                      <div className="mt-2">
                        <strong className="text-xl font-black text-indigo-600 dark:text-indigo-400 block leading-none tabular-nums">
                          {totalCount}
                        </strong>
                        <small className="text-[11px] text-slate-500 dark:text-slate-400">
                          {appsCount} apps · {profilesCount} profiles
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Working Queue */}
            <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Working queue</h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['all', 'All work items'],
                    ['apps', 'Applications'],
                    ['profiles', 'Profile only'],
                    ['students', 'Student directory']
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => {
                        setView(id);
                        setPage(0);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        view === id
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-300'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Search name / mobile / ID
                  </label>
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(0);
                      }}
                      placeholder="e.g. Henna, AC-018, 9995..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Stage</label>
                  <select
                    value={stageFilter}
                    onChange={(e) => {
                      setStageFilter(e.target.value);
                      setPage(0);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    <option value="all">All stages</option>
                    {ALL_STAGE_NAMES.map((n, i) => (
                      <option key={n} value={n}>
                        {i < 11 ? `${String(i + 1).padStart(2, '0')} · ` : ''}
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Review status
                  </label>
                  <select
                    value={reviewFilter}
                    onChange={(e) => {
                      setReviewFilter(e.target.value);
                      setPage(0);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    <option value="all">All</option>
                    <option value="pending">Pending review</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="missing">Missing / candidate identity</option>
                    <option value="duplicate">Duplicate / shared phone flag</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Sort</label>
                  <select
                    value={sortBy}
                    onChange={(e) => {
                      setSortBy(e.target.value);
                      setPage(0);
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    <option value="priority">Pending first</option>
                    <option value="name">Name A–Z</option>
                    <option value="stage">Stage order</option>
                    <option value="date">Next action date</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {filteredList.visible.length} matching {view === 'students' ? 'students' : 'work items'} /{' '}
                  {filteredList.baseTotal}
                </span>
                <button
                  onClick={() => {
                    setSearch('');
                    setStageFilter('all');
                    setReviewFilter('all');
                    setSortBy('priority');
                    setPage(0);
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 flex items-center gap-1"
                >
                  <Filter size={12} /> Clear filters
                </button>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 uppercase text-[11px] border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2.5 px-3">Student / ID</th>
                      <th className="py-2.5 px-3">Mobile</th>
                      <th className="py-2.5 px-3">Record Type</th>
                      <th className="py-2.5 px-3">Workflow Stage</th>
                      <th className="py-2.5 px-3">Review</th>
                      <th className="py-2.5 px-3">Next Date</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                    {pageRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          No matching records.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((x) => {
                        const reviewed = rowReviewed(x);
                        const stageLabel =
                          x.dir && x.links.length > 1 ? 'Multiple applications' : stageOf(x.r);
                        const nd = itemNextDate(x) || '—';

                        return (
                          <tr
                            key={x.key}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-700/30 transition"
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {x.s.fullName || 'Unnamed'}
                              </div>
                              <div className="text-[11px] text-slate-400">{x.s.studentId}</div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                              {getPhone(x.s) || <span className="text-amber-600">Missing</span>}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-700 dark:text-slate-200">{x.kind}</div>
                              {x.a?.applicationId && (
                                <div className="text-[11px] text-slate-400">{x.a.applicationId}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px]">
                                {stageLabel}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              {reviewed ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px]">
                                  <CheckCircle2 size={12} /> Reviewed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold text-[11px]">
                                  <Clock size={12} /> Pending
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{nd}</td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                onClick={() => openItem(x)}
                                className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 font-semibold text-xs"
                              >
                                {x.dir && x.links.length > 1 ? 'Open links' : 'Review'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between pt-2 text-xs text-slate-600 dark:text-slate-300">
                <button
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  ← Previous
                </button>
                <span>
                  Page {safePage + 1} / {totalPages}
                </span>
                <button
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            </section>
          </>
        )}
      </div>

      {/* Slide-over Review Drawer */}
      {drawerOpen && currentItem && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-[1px]">
          <div className="w-full max-w-[720px] h-full bg-white dark:bg-slate-800 flex flex-col shadow-2xl">
            {/* Drawer Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between border-b-4 border-lime-400">
              <div>
                <h2 className="text-lg font-bold">{currentItem.s.fullName}</h2>
                <div className="text-xs text-slate-300 flex items-center gap-2">
                  <span>
                    {currentItem.s.studentId} •{' '}
                    {currentItem.a ? currentItem.a.applicationId : 'Profile only'}
                  </span>
                  <Link
                    to={`/students/${currentItem.s._id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-lime-300 hover:underline"
                  >
                    Student 360° <ExternalLink size={11} />
                  </Link>
                </div>
              </div>
              <button
                onClick={closeDrawer}
                className="p-1.5 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">

              {/* 01 / STUDENT IDENTITY */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 border-b border-slate-200 dark:border-slate-700 pb-1.5 mb-3">
                  01 / Student Identity
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Saved name / full name</label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Mobile number</label>
                    <input
                      type="tel"
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Course / COV</label>
                    <input
                      type="text"
                      list="desk-courses"
                      value={form.course}
                      onChange={(e) => setForm({ ...form, course: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                    <datalist id="desk-courses">
                      <option value="LMV" />
                      <option value="MCWG" />
                      <option value="MCWOG" />
                      <option value="LMV + MCWG" />
                      <option value="HEAVY" />
                      <option value="4 Wheeler" />
                      <option value="2 Wheeler" />
                      <option value="Both" />
                      <option value="RTO SERVICE" />
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Service</label>
                    <input
                      type="text"
                      list="desk-services"
                      value={form.service}
                      onChange={(e) => setForm({ ...form, service: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                    <datalist id="desk-services">
                      <option value="Fresh Licence" />
                      <option value="New Driving Licence" />
                      <option value="Post Licence Training" />
                      <option value="Renewal" />
                      <option value="Additional Class" />
                      <option value="RTO Service" />
                    </datalist>
                  </div>
                </div>
              </div>

              {/* 02 / APPLICATION STAGE */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 border-b border-slate-200 dark:border-slate-700 pb-1.5 mb-3">
                  02 / Application Stage
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold mb-1">Current workflow stage</label>
                    <select
                      value={form.editStage}
                      onChange={(e) => setForm({ ...form, editStage: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 font-semibold"
                    >
                      {ALL_STAGE_NAMES.map((n, i) => (
                        <option key={n} value={n}>
                          {i < 11 ? `${String(i + 1).padStart(2, '0')} · ` : ''}
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Test result / component</label>
                    <input
                      type="text"
                      list="desk-results"
                      value={form.result}
                      onChange={(e) => setForm({ ...form, result: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                    <datalist id="desk-results">
                      <option value="Not recorded" />
                      <option value="LL Passed" />
                      <option value="LL Failed" />
                      <option value="Final Passed" />
                      <option value="Final Failed – Road" />
                      <option value="Final Failed – H" />
                      <option value="Final Failed – Both" />
                      <option value="Final Failed – Other" />
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Fee review (workflow only)</label>
                    <select
                      value={form.feeStatus}
                      onChange={(e) => setForm({ ...form, feeStatus: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    >
                      <option value="">Not reviewed</option>
                      <option value="Pending collection">Pending collection</option>
                      <option value="Reconciliation required">Reconciliation required</option>
                      <option value="Settled – verified">Settled – verified</option>
                      <option value="Not applicable">Not applicable</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold mb-1">LL test / booking date</label>
                    <input
                      type="date"
                      value={form.llDate}
                      onChange={(e) => setForm({ ...form, llDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">LL issue date (student)</label>
                    <input
                      type="date"
                      value={form.llIssue}
                      onChange={(e) => setForm({ ...form, llIssue: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">LL expiry (student)</label>
                    <input
                      type="date"
                      value={form.llExpiry}
                      onChange={(e) => setForm({ ...form, llExpiry: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Final test / retest date</label>
                    <input
                      type="date"
                      value={form.finalDate}
                      onChange={(e) => setForm({ ...form, finalDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Next action</label>
                    <input
                      type="text"
                      value={form.nextAction}
                      onChange={(e) => setForm({ ...form, nextAction: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Next action date</label>
                    <input
                      type="date"
                      value={form.nextDate}
                      onChange={(e) => setForm({ ...form, nextDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
                {form.editStage === 'Final Test Slot Booked' && (
                  (() => {
                    const bal = currentItem.a
                      ? Number(currentItem.a.feeStructure?.balanceDue ?? 0)
                      : Math.max(0, Number(currentItem.s.totalFee ?? 0) - Number(currentItem.s.paidAmount ?? 0));
                    return bal > 0 ? (
                      <div className="mt-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                        Readiness note: Outstanding balance of ₹{bal.toLocaleString('en-IN')} remains before RTO final test.
                      </div>
                    ) : null;
                  })()
                )}
              </div>

              {/* 03 / REVIEW & APPROVAL */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 border-b border-slate-200 dark:border-slate-700 pb-1.5 mb-3">
                  03 / Review & Approval
                </h3>
                <p className="text-[11px] text-slate-500 mb-2">
                  {currentItem.a
                    ? `Application fee: ${formatFee(currentItem.a.feeStructure?.netPayable)} • Received: ${formatFee(
                        currentItem.a.feeStructure?.totalReceived
                      )} • Balance: ${formatFee(currentItem.a.feeStructure?.balanceDue)}`
                    : `Student total fee: ${formatFee(currentItem.s.totalFee)} • Paid: ${formatFee(
                        currentItem.s.paidAmount
                      )}`}
                </p>

                <label className="block font-bold mb-1">Verification evidence / remarks</label>
                <textarea
                  rows={3}
                  value={form.reviewNote}
                  onChange={(e) => setForm({ ...form, reviewNote: e.target.value })}
                  placeholder="e.g. Student called; LL result confirmed; name correction source..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                />

                <label className="flex items-start gap-2.5 mt-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.confirmed}
                    onChange={(e) => setForm({ ...form, confirmed: e.target.checked })}
                    className="w-4 h-4 mt-0.5 accent-indigo-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-200">
                    Confirm identity &amp; stage classification
                  </span>
                </label>

                {!currentItem.a && (
                  <label className="flex items-start gap-2.5 mt-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.createApp}
                      onChange={(e) => setForm({ ...form, createApp: e.target.checked })}
                      className="w-4 h-4 mt-0.5 accent-indigo-600"
                    />
                    <span className="text-xs text-indigo-700 dark:text-indigo-300 font-semibold">
                      Create linked application record
                    </span>
                  </label>
                )}

                {formError && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 text-amber-800 dark:text-amber-300 font-semibold">
                    {formError}
                  </div>
                )}
              </div>

              {/* 04 / ORIGINAL SOURCE */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 border-b border-slate-200 dark:border-slate-700 pb-1.5 mb-2">
                  04 / Original Source (Read Only)
                </h3>
                <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] whitespace-pre-wrap break-words max-h-56 overflow-y-auto text-slate-600 dark:text-slate-300">
                  {[
                    `Student source: ${currentItem.s.source || currentItem.s.legacySource || '—'}`,
                    `Legacy category: ${currentItem.s.category || '—'}`,
                    `Current status: ${currentItem.s.currentStatus || '—'}`,
                    `Lifecycle status: ${currentItem.a?.lifecycleStatus || '—'}`,
                    `Original notes: ${currentItem.s.notes || '—'}`,
                    `Student flags: ${JSON.stringify(currentItem.s.flags || [])}`,
                    `Application flags: ${JSON.stringify(currentItem.a?.flags || [])}`,
                    `Previous workflow reason: ${currentItem.r.workflowReason || '—'}`
                  ].join('\n')}
                </pre>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-wrap gap-2">
              {canAction('applications.update_stage') && (
                <>
                  <button
                    disabled={saving}
                    onClick={() => handleSave(false)}
                    className="px-4 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-bold text-xs disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    disabled={saving}
                    onClick={() => handleSave(true)}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save & Next →'}
                  </button>
                </>
              )}
              <button
                disabled={saving}
                onClick={handleSkipPending}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 font-semibold text-xs flex items-center gap-1 ml-auto"
              >
                <SkipForward size={14} /> Skip pending →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </MainLayout>
  );
};

export default ApplicationDeskPage;
