import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import MainLayout from '../../layouts/MainLayout';
import Navbar from '../../components/Navbar';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { downloadSchedulePdf } from '../../utils/schedulePdfGenerator';
import { useAuth } from '../../context/AuthContext';
import {
  getClassPlanningData,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  startScheduleSession,
  updateScheduleAttendance,
  completeSchedule,
  bulkCreateSchedules
} from '../../services/classService';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  LayoutGrid,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Square,
  Table,
  Trash2,
  Users,
  X,
  Zap
} from 'lucide-react';

const CLASS_TYPES = [
  'Road & H',
  'Road Only',
  'H Only',
  'Reverse / Parking',
  'Slope / Hill',
  'Test Practice (RTO)',
  'Theory / LL Class'
];

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DEFAULT_REMIND_TEMPLATE =
  'Hi {name}, this is RAZAIN – BENZ Driving School, West Kodur. Your {type} class is on {date} at {time}. Instructor: {instructor}. Please confirm availability with the office.';

const pad = (n) => String(n).padStart(2, '0');
const toYmd = (d) => {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
};
const todayStr = () => toYmd(new Date());
const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (s, n) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return toYmd(d);
};
const dow = (s) => parseYmd(s).getDay();
const mondayOf = (s) => {
  const d = dow(s);
  return addDays(s, d === 0 ? -6 : 1 - d);
};
const fmtDate = (s) =>
  s ? parseYmd(s).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' }) : '—';
const fmtDateL = (s) =>
  s
    ? parseYmd(s).toLocaleDateString('en-IN', {
        weekday: 'long',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : '—';

const attCounts = (session) => {
  const counts = { P: 0, L: 0, A: 0, U: 0 };
  if (!session || !Array.isArray(session.studentIds)) return counts;
  const att = session.attendance || {};
  session.studentIds.forEach((stId) => {
    const mark = att[stId];
    if (mark === 'P') counts.P += 1;
    else if (mark === 'L') counts.L += 1;
    else if (mark === 'A') counts.A += 1;
    else counts.U += 1;
  });
  return counts;
};

const to24h = (str, fallback = '07:00') => {
  if (!str) return fallback;
  const m = String(str).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return fallback;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const mer = (m[3] || '').toUpperCase();
  if (mer === 'PM' && h < 12) h += 12;
  if (mer === 'AM' && h === 12) h = 0;
  return `${pad(h)}:${min}`;
};

const parseTimeSlot = (slot) => {
  if (!slot) return { start: '07:00', end: '09:00' };
  const parts = String(slot).split('-');
  return {
    start: to24h(parts[0], '07:00'),
    end: to24h(parts[1], '09:00')
  };
};

const t12 = (t) => {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${pad(m || 0)} ${ap}`;
};

const mins = (t) => {
  if (!t) return 0;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};
const nowMins = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

const normPhone = (p) => {
  const n = String(p || '').replace(/\D/g, '');
  return n.length === 12 && n.startsWith('91') ? n.slice(2) : n;
};
const getPhone = (s) => s?.primaryMobile || s?.phone || '';

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+@-]/.test(s) && !/^[-+]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const ClassPlanningPage = () => {
  const { user, canAction } = useAuth();
  const isStaff = ['Superadmin', 'Admin', 'Manager', 'Staff'].includes(user?.role);
  const isAdmin = ['Superadmin', 'Admin'].includes(user?.role);
  const isSuperAdmin = user?.role === 'Superadmin';

  const [rawSchedules, setRawSchedules] = useState([]);
  const [batches, setBatches] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [tab, setTab] = useState('live'); // 'live' | 'week' | 'students' | 'reports'
  const [curDate, setCurDate] = useState(todayStr());
  const [dateMode, setDateMode] = useState('single'); // 'single' | 'range'
  const [rangeStart, setRangeStart] = useState(todayStr());
  const [rangeEnd, setRangeEnd] = useState(addDays(todayStr(), 6));
  const [weekStart, setWeekStart] = useState(mondayOf(todayStr()));
  const [liveInstructor, setLiveInstructor] = useState('');
  const [liveStatus, setLiveStatus] = useState('');
  const [liveViewMode, setLiveViewMode] = useState('grid'); // 'grid' | 'table'

  const [stuQ, setStuQ] = useState('');
  const [stuBatch, setStuBatch] = useState('');
  const [stuFilter, setStuFilter] = useState('all');

  const [repFrom, setRepFrom] = useState(`${todayStr().slice(0, 8)}01`);
  const [repTo, setRepTo] = useState(todayStr());

  const [tick, setTick] = useState(Date.now());
  const [toast, setToast] = useState('');

  // Modals
  const [sessionModal, setSessionModal] = useState(null);
  const [attModal, setAttModal] = useState(null);
  const [completeModal, setCompleteModal] = useState(null);
  const [remindModal, setRemindModal] = useState(null);
  const [studentModal, setStudentModal] = useState(null);
  const [detailsModal, setDetailsModal] = useState(null);
  const [saving, setSaving] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const fetchAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getClassPlanningData();
      const d = res?.data || res;
      setRawSchedules(d?.schedules || []);
      setBatches(d?.batches || []);
      setInstructors(d?.instructors || []);
      setVehicles(d?.vehicles || []);
      setStudents(d?.students || []);
      setClasses(d?.classes || []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load Class Planning 360');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Normalize schedules for consistent 24h start/end & lookups
  const sessions = useMemo(() => {
    return rawSchedules.map((s) => {
      const parsed = parseTimeSlot(s.timeSlot);
      const start = s.startTime || parsed.start;
      const end = s.endTime || parsed.end;
      const dateStr = toYmd(s.date);
      const batchId = s.batch?._id ? String(s.batch._id) : String(s.batch || '');
      const instructorId = s.instructorRef?._id
        ? String(s.instructorRef._id)
        : String(s.instructorRef || '');
      const vehicleId = s.vehicleRef?._id ? String(s.vehicleRef._id) : String(s.vehicleRef || '');
      const studentIds = (s.students || []).map((st) => (st?._id ? String(st._id) : String(st)));

      return {
        ...s,
        id: String(s._id),
        dateStr,
        start,
        end,
        batchId,
        batchName: s.batch?.name || s.batch?.batchName || 'No batch',
        instructorId,
        instructorName: s.instructorRef?.name || s.instructor || '—',
        vehicleId,
        vehicleLabel: s.vehicleRef
          ? `${s.vehicleRef.vehicleNumber || s.vehicleRef.vehicleNo || ''}${
              s.vehicleRef.model ? ` (${s.vehicleRef.model})` : ''
            }`
          : s.vehicleNo || '—',
        studentIds,
        attendance: s.attendance || {},
        studentNotes: s.studentNotes || {}
      };
    });
  }, [rawSchedules]);

  const stuMap = useMemo(() => new Map(students.map((s) => [String(s._id), s])), [students]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [String(b._id), b])), [batches]);

  const sessionStatus = (s) => {
    if (s.status === 'Scheduled' || s.status === 'Planned' || s.status === 'Approved') {
      const t = todayStr();
      if (s.dateStr < t || (s.dateStr === t && mins(s.end) < nowMins())) return 'Overdue';
      return 'Scheduled';
    }
    if (s.status === 'Done') return 'Completed';
    return s.status;
  };

  const findConflicts = (candidate, list = sessions) => {
    const out = [];
    const a = mins(candidate.start);
    const b = mins(candidate.end);
    if (!candidate.start || !candidate.end || !candidate.dateStr) return out;
    if (b <= a) out.push('End time must be after start time.');

    for (const o of list) {
      if (o.id === candidate.id || o.status === 'Cancelled' || o.dateStr !== candidate.dateStr) {
        continue;
      }
      if (!(mins(o.start) < b && a < mins(o.end))) continue;
      const lbl = `${o.batchName} (${t12(o.start)}–${t12(o.end)})`;
      if (candidate.instructorId && o.instructorId === candidate.instructorId) {
        out.push(`Instructor ${o.instructorName} already booked: ${lbl}`);
      }
      if (candidate.vehicleId && o.vehicleId === candidate.vehicleId) {
        out.push(`Vehicle ${o.vehicleLabel} already booked: ${lbl}`);
      }
      const shared = (candidate.studentIds || []).filter((x) => o.studentIds.includes(x));
      if (shared.length) {
        const names = shared
          .map((id) => stuMap.get(id)?.fullName || id)
          .slice(0, 3)
          .join(', ');
        out.push(`${shared.length} student(s) also in ${lbl}: ${names}`);
      }
    }
    return out;
  };

  // Per-student attendance & 25-class-equivalent stats
  const studentStatsMap = useMemo(() => {
    const map = new Map();
    for (const s of students) {
      map.set(String(s._id), {
        P: 0,
        L: 0,
        A: 0,
        done: 0,
        last: null,
        booked: 0,
        km: s.trainingProgress?.totalKm || 0,
        H: s.trainingProgress?.hTrackClassesCount || 0,
        eq: s.trainingProgress?.equivalentClasses || 0
      });
    }

    const t = todayStr();
    for (const ses of sessions) {
      if (ses.status === 'Cancelled') continue;
      const st = sessionStatus(ses);
      for (const sid of ses.studentIds) {
        const rec = map.get(sid);
        if (!rec) continue;
        if (st === 'Completed') {
          const mark = ses.attendance[sid];
          if (mark === 'P') rec.P++;
          else if (mark === 'L') rec.L++;
          else if (mark === 'A') rec.A++;
          if (mark === 'P' || mark === 'L') {
            rec.done++;
            if (!rec.last || ses.dateStr > rec.last) rec.last = ses.dateStr;
          }
        } else if (ses.dateStr >= t) {
          rec.booked++;
        }
      }
    }

    return map;
  }, [students, sessions]);

  const dataIssues = useMemo(() => {
    const out = [];
    const ph = new Map();
    const nm = new Map();

    for (const s of students) {
      const phoneVal = getPhone(s);
      const p = normPhone(phoneVal);
      if (p) ph.set(p, [...(ph.get(p) || []), s]);
      const k = String(s.fullName || '').trim().toLowerCase();
      if (k) nm.set(k, [...(nm.get(k) || []), s]);

      if (!s.batch) {
        out.push({ id: String(s._id), lvl: 'w', msg: `${s.fullName} (${s.studentId}) has no batch` });
      }
      if (!phoneVal) {
        out.push({ id: String(s._id), lvl: 'w', msg: `${s.fullName} (${s.studentId}) has no phone` });
      }
    }
    for (const [, arr] of ph) {
      if (arr.length > 1) {
        out.push({
          id: String(arr[0]._id),
          lvl: 'e',
          msg: `Same phone used by ${arr.length} students: ${arr.map((x) => x.fullName).join(', ')}`
        });
      }
    }
    for (const [, arr] of nm) {
      if (arr.length > 1) {
        out.push({
          id: String(arr[0]._id),
          lvl: 'w',
          msg: `Same name "${arr[0].fullName}" ×${arr.length} — check for duplicates`
        });
      }
    }
    return out;
  }, [students]);

  // Live Board computed data
  const liveList = useMemo(() => {
    return sessions
      .filter((s) => {
        const dateOk =
          dateMode === 'range'
            ? (!rangeStart || s.dateStr >= rangeStart) && (!rangeEnd || s.dateStr <= rangeEnd)
            : s.dateStr === curDate;
        return (
          dateOk &&
          (!liveInstructor || s.instructorId === liveInstructor) &&
          (!liveStatus || sessionStatus(s) === liveStatus)
        );
      })
      .sort((a, b) => {
        if (a.dateStr !== b.dateStr) return a.dateStr.localeCompare(b.dateStr);
        return mins(a.start) - mins(b.start);
      });
  }, [sessions, curDate, dateMode, rangeStart, rangeEnd, liveInstructor, liveStatus]);

  const liveKpis = useMemo(() => {
    const uniq = new Set();
    let mk = 0;
    let pr = 0;
    let liveCount = 0;
    let doneCount = 0;
    let overdueCount = 0;
    let activeSessions = 0;

    for (const s of liveList) {
      const st = sessionStatus(s);
      if (st !== 'Cancelled') {
        activeSessions++;
        s.studentIds.forEach((id) => uniq.add(id));
      }
      if (st === 'Live') liveCount++;
      if (st === 'Completed') {
        doneCount++;
        s.studentIds.forEach((id) => {
          const mark = s.attendance[id];
          if (mark) {
            mk++;
            if (mark !== 'A') pr++;
          }
        });
      }
      if (st === 'Overdue') overdueCount++;
    }

    return {
      activeSessions,
      liveCount,
      doneCount,
      overdueCount,
      studentsCount: uniq.size,
      attPct: mk ? `${Math.round((pr / mk) * 100)}%` : '—'
    };
  }, [liveList]);

  const nextUpSession = useMemo(() => {
    if (curDate !== todayStr()) return null;
    const nm = nowMins();
    return liveList.find((s) => sessionStatus(s) === 'Scheduled' && mins(s.start) >= nm) || null;
  }, [liveList, curDate, tick]);

  // Actions
  const handleStart = async (s) => {
    if (!s.studentIds.length || !s.instructorId || !s.vehicleId) {
      alert('Assign students, instructor, and vehicle first.');
      return;
    }
    if (
      !window.confirm(
        'Confirm that you checked each student identity, valid LL/licence, training eligibility, vehicle, and instructor availability. Start actual class now?'
      )
    ) {
      return;
    }
    const conf = findConflicts(s);
    if (
      conf.length &&
      !window.confirm(`This class has conflicts:\n\n${conf.join('\n')}\n\nStart anyway?`)
    ) {
      return;
    }

    try {
      await startScheduleSession(s.id);
      showToast('Class started ▶');
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to start session');
    }
  };

  const handleCopyNextWeek = async (s) => {
    const nextDate = addDays(s.dateStr, 7);
    const conf = findConflicts({ ...s, id: 'new', dateStr: nextDate });
    if (
      conf.length &&
      !window.confirm(`Copy has conflicts:\n${conf.join('\n')}\n\nSave anyway?`)
    ) {
      return;
    }

    try {
      await createSchedule({
        batch: s.batchId,
        date: nextDate,
        timeSlot: `${t12(s.start)} - ${t12(s.end)}`,
        startTime: s.start,
        endTime: s.end,
        classType: s.classType,
        instructor: s.instructorName,
        instructorRef: s.instructorId || null,
        vehicleNo: s.vehicleRef?.vehicleNumber || s.vehicleNo || '',
        vehicleRef: s.vehicleId || null,
        section: s.section || 'General',
        students: s.studentIds,
        remarks: s.remarks || '',
        status: 'Scheduled'
      });
      showToast(`Copied to ${fmtDate(nextDate)}`);
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to copy session');
    }
  };

  const handleCancelSession = async (s) => {
    const reason = window.prompt(
      'Reason for cancelling this class? (e.g. rain, vehicle repair, instructor leave)',
      ''
    );
    if (reason === null) return;
    try {
      await updateSchedule(s.id, { status: 'Cancelled', cancelReason: reason });
      showToast('Session cancelled');
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to cancel session');
    }
  };

  const handleRestoreSession = async (s) => {
    try {
      await updateSchedule(s.id, { status: 'Scheduled', cancelReason: '' });
      showToast('Session restored');
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to restore session');
    }
  };

  const handleDeleteSession = async (s) => {
    if (!window.confirm('Delete this session permanently?')) return;
    try {
      await deleteSchedule(s.id);
      showToast('Session deleted');
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to delete session');
    }
  };

  const handleAutoPlan = async (fromDate, toDate) => {
    const t = todayStr();
    const toCreate = [];

    for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
      if (d < t) continue;
      const dayIdx = dow(d);
      const dayName = DAY_NAMES[dayIdx];

      for (const b of batches) {
        if (b.status && b.status !== 'Active') continue;
        const bId = String(b._id);
        const batchStudents = students.filter(
          (st) => String(st.batch) === bId && !st.courseCompleted && st.currentStatus !== 'Dropped'
        );
        if (!batchStudents.length) continue;

        // Match batch days if defined
        if (Array.isArray(b.days) && b.days.length) {
          const matchesDay = b.days.some(
            (bd) => bd === dayIdx || String(bd).toLowerCase().startsWith(dayName.toLowerCase())
          );
          if (!matchesDay) continue;
        }

        // Skip if already scheduled on this date
        const exists = sessions.some(
          (s) => s.batchId === bId && s.dateStr === d && s.status !== 'Cancelled'
        );
        if (exists) continue;

        const parsed = parseTimeSlot(b.timeSlot);
        const start = to24h(b.startTime, parsed.start);
        const end = to24h(b.endTime, parsed.end);

        const matchedInst = instructors.find(
          (i) =>
            (b.instructorRef && String(i._id) === String(b.instructorRef)) ||
            i.name?.toLowerCase() === String(b.instructor || '').toLowerCase()
        );
        const matchedVeh = vehicles.find(
          (v) =>
            (b.vehicleRef && String(v._id) === String(b.vehicleRef)) ||
            v.vehicleNumber?.toLowerCase() === String(b.vehicleNo || '').toLowerCase()
        );

        const safeSection = ['Morning', 'Afternoon', 'Evening', 'General'].includes(b.session)
          ? b.session
          : 'General';

        toCreate.push({
          batch: bId,
          date: d,
          day: dayName,
          timeSlot: b.timeSlot || `${t12(start)} - ${t12(end)}`,
          startTime: start,
          endTime: end,
          classType: CLASS_TYPES[0],
          instructor: matchedInst?.name || b.instructor || 'Unassigned',
          instructorRef: matchedInst?._id || null,
          vehicleNo: matchedVeh?.vehicleNumber || b.vehicleNo || '',
          vehicleRef: matchedVeh?._id || null,
          section: safeSection,
          students: batchStudents.map((st) => st._id),
          status: 'Scheduled',
          remarks: 'Auto-planned from batch schedule'
        });
      }
    }

    if (!toCreate.length) {
      alert('Nothing to add — check active batches, assigned students, and upcoming dates.');
      return;
    }

    if (!window.confirm(`Create ${toCreate.length} class session(s) from batch schedules?`)) return;

    try {
      await bulkCreateSchedules(toCreate);
      showToast(`${toCreate.length} sessions created`);
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Auto-plan failed');
    }
  };

  const openNewSession = (presetDate = curDate) => {
    setSessionModal({
      id: null,
      batchId: '',
      dateStr: presetDate,
      classType: CLASS_TYPES[0],
      start: '07:00',
      end: '09:00',
      instructorId: '',
      vehicleId: '',
      studentIds: [],
      remarks: '',
      repeat: '0',
      batchOnly: false,
      searchQ: ''
    });
  };

  const openEditSession = (s) => {
    setSessionModal({
      id: s.id,
      batchId: s.batchId,
      dateStr: s.dateStr,
      classType: s.classType || CLASS_TYPES[0],
      start: s.start,
      end: s.end,
      instructorId: s.instructorId,
      vehicleId: s.vehicleId,
      studentIds: [...s.studentIds],
      remarks: s.remarks || '',
      repeat: '0',
      batchOnly: Boolean(s.batchId),
      searchQ: ''
    });
  };

  const saveSessionModal = async () => {
    if (!sessionModal) return;
    if (!sessionModal.batchId && (!sessionModal.studentIds || sessionModal.studentIds.length === 0)) {
      return alert('Select a batch or at least one student.');
    }
    if (!sessionModal.dateStr || !sessionModal.start || !sessionModal.end) {
      return alert('Date, start, and end time are required.');
    }
    if (mins(sessionModal.end) <= mins(sessionModal.start)) {
      return alert('End time must be after start time.');
    }

    const instObj = instructors.find((i) => String(i._id) === sessionModal.instructorId);
    const vehObj = vehicles.find((v) => String(v._id) === sessionModal.vehicleId);
    const batchObj = batchMap.get(sessionModal.batchId);

    const conf = findConflicts(sessionModal);
    if (
      conf.length &&
      !window.confirm(`Conflicts found:\n\n${conf.join('\n')}\n\nSave anyway?`)
    ) {
      return;
    }

    try {
      setSaving(true);
      const safeSection = ['Morning', 'Afternoon', 'Evening', 'General'].includes(batchObj?.session)
        ? batchObj.session
        : 'General';

      const basePayload = {
        batch: sessionModal.batchId || null,
        date: sessionModal.dateStr,
        timeSlot: `${t12(sessionModal.start)} - ${t12(sessionModal.end)}`,
        startTime: sessionModal.start,
        endTime: sessionModal.end,
        classType: sessionModal.classType,
        instructor: instObj?.name || 'Unassigned',
        instructorRef: instObj?._id || null,
        vehicleNo: vehObj?.vehicleNumber || '',
        vehicleRef: vehObj?._id || null,
        section: safeSection,
        students: sessionModal.studentIds,
        remarks: sessionModal.remarks.trim(),
        ...(sessionModal.id ? {} : { status: 'Scheduled' })
      };

      if (sessionModal.id) {
        await updateSchedule(sessionModal.id, basePayload);
        showToast('Session updated');
      } else {
        let dates = [sessionModal.dateStr];
        if (sessionModal.repeat === 'w4') {
          dates = [0, 1, 2, 3].map((i) => addDays(sessionModal.dateStr, i * 7));
        } else if (sessionModal.repeat === 'w8') {
          dates = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => addDays(sessionModal.dateStr, i * 7));
        }
        if (dates.length === 1) {
          await createSchedule(basePayload);
        } else {
          await bulkCreateSchedules(dates.map((d) => ({ ...basePayload, date: d })));
        }
        const selectedStudents = students.filter((s) =>
          (sessionModal.studentIds || []).includes(s._id)
        );
        downloadSchedulePdf({
          batchName: batchObj?.name || 'Individual Session',
          sessionLabel: batchObj?.session || '',
          date: sessionModal.dateStr,
          timeSlot: basePayload.timeSlot,
          classType: sessionModal.classType,
          instructor: basePayload.instructor,
          vehicle: vehObj
            ? `${vehObj.vehicleNumber}${vehObj.model ? ` (${vehObj.model})` : ''}`
            : basePayload.vehicleNo || 'N/A',
          remarks: basePayload.remarks,
          students: selectedStudents,
          repeatDates: dates
        });
        setCurDate(sessionModal.dateStr);
        showToast(`${dates.length} session(s) scheduled`);
      }
      setSessionModal(null);
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to save session');
    } finally {
      setSaving(false);
    }
  };

  const openAttendance = (s) => {
    setAttModal({
      session: s,
      attendance: { ...s.attendance },
      studentNotes: { ...s.studentNotes }
    });
  };

  const saveAttendanceModal = async () => {
    if (!attModal) return;
    try {
      setSaving(true);
      await updateScheduleAttendance(attModal.session.id, {
        attendance: attModal.attendance,
        studentNotes: attModal.studentNotes
      });
      setAttModal(null);
      showToast('Attendance saved');
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to save attendance');
    } finally {
      setSaving(false);
    }
  };

  const openComplete = (s) => {
    const veh = vehicles.find((v) => String(v._id) === s.vehicleId);
    setCompleteModal({
      session: s,
      kmStart: s.kmStart ?? veh?.currentOdometer ?? '',
      kmEnd: s.kmEnd ?? '',
      summary: s.summary || '',
      markUnmarkedAbsent: false
    });
  };

  const submitCompleteModal = async () => {
    if (!completeModal) return;
    const { session, kmStart, kmEnd, summary, markUnmarkedAbsent } = completeModal;
    const ks = kmStart !== '' ? Number(kmStart) : null;
    const ke = kmEnd !== '' ? Number(kmEnd) : null;
    if (ks !== null && ke !== null && ke < ks) {
      return alert('End km is less than start km.');
    }

    const attCopy = { ...session.attendance };
    const unmarked = session.studentIds.filter((id) => !attCopy[id]);
    if (unmarked.length && !markUnmarkedAbsent) {
      return alert('Mark attendance for all students before completing, or tick "Mark unmarked Absent".');
    }
    if (unmarked.length && markUnmarkedAbsent) {
      unmarked.forEach((id) => {
        attCopy[id] = 'A';
      });
    }

    const durHrs = Math.max(0.5, (mins(session.end) - mins(session.start)) / 60);

    try {
      setSaving(true);
      await completeSchedule(session.id, {
        kmStart: ks,
        kmEnd: ke,
        km: ks !== null && ke !== null ? ke - ks : 10,
        hours: durHrs,
        summary,
        attendance: attCopy,
        studentNotes: session.studentNotes
      });
      setCompleteModal(null);
      showToast('Class completed & progress synced ✓');
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to complete session');
    } finally {
      setSaving(false);
    }
  };

  // Filtered Students list
  const filteredStudents = useMemo(() => {
    const q = stuQ.trim().toLowerCase();
    const issueIds = new Set(dataIssues.map((i) => i.id));

    return students
      .filter((s) => {
        const sid = String(s._id);
        const st = studentStatsMap.get(sid) || { A: 0, booked: 0, eq: 0 };
        if (q && !`${s.fullName} ${s.studentId} ${getPhone(s)}`.toLowerCase().includes(q)) return false;
        if (stuBatch && String(s.batch) !== stuBatch) return false;
        if (stuFilter === 'active' && s.courseCompleted) return false;
        if (
          stuFilter === 'risk' &&
          !(st.A >= 2 || (!s.courseCompleted && s.currentStatus !== 'Dropped' && !st.booked))
        ) {
          return false;
        }
        if (stuFilter === 'near' && st.eq < 20) return false;
        if (stuFilter === 'issues' && !issueIds.has(sid)) return false;
        return true;
      })
      .sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')));
  }, [students, stuQ, stuBatch, stuFilter, studentStatsMap, dataIssues]);

  // Reports computed data
  const reportsData = useMemo(() => {
    const ss = sessions.filter((s) => s.dateStr >= repFrom && s.dateStr <= repTo);
    const done = ss.filter((s) => sessionStatus(s) === 'Completed');
    const cancelled = ss.filter((s) => s.status === 'Cancelled');
    const overdue = ss.filter((s) => sessionStatus(s) === 'Overdue');

    const hrsOf = (s) => {
      if (s.startedAt && s.endedAt && new Date(s.endedAt) > new Date(s.startedAt)) {
        return (new Date(s.endedAt) - new Date(s.startedAt)) / 3600000;
      }
      return Math.max(0, (mins(s.end) - mins(s.start)) / 60);
    };
    const kmOf = (s) => (s.kmEnd != null && s.kmStart != null ? Math.max(0, s.kmEnd - s.kmStart) : 0);
    const attPctOf = (list) => {
      let m = 0;
      let p = 0;
      list.forEach((s) =>
        s.studentIds.forEach((id) => {
          const a = s.attendance[id];
          if (a) {
            m++;
            if (a !== 'A') p++;
          }
        })
      );
      return m ? `${Math.round((p / m) * 100)}%` : '—';
    };

    const groupBy = (arr, fn) => {
      const m = new Map();
      arr.forEach((s) => {
        const k = fn(s) || 'Unassigned';
        m.set(k, [...(m.get(k) || []), s]);
      });
      return [...m.entries()];
    };

    const byInstructor = groupBy(done, (s) => s.instructorName);
    const byVehicle = groupBy(done, (s) => s.vehicleLabel);
    const byBatch = groupBy(ss, (s) => s.batchName);
    const byType = groupBy(done, (s) => s.classType || 'Road & H');

    const risk = students
      .filter((s) => !s.courseCompleted && s.currentStatus !== 'Dropped')
      .map((s) => ({ s, st: studentStatsMap.get(String(s._id)) || { A: 0, booked: 0, done: 0 } }))
      .filter((x) => x.st.A >= 2 || !x.st.booked);

    return {
      ss,
      plannedCount: ss.filter((s) => s.status !== 'Cancelled').length,
      done,
      cancelled,
      overdue,
      totalHrs: done.reduce((a, s) => a + hrsOf(s), 0),
      totalKm: done.reduce((a, s) => a + kmOf(s), 0),
      attPct: attPctOf(done),
      byInstructor,
      byVehicle,
      byBatch,
      byType,
      risk,
      hrsOf,
      kmOf,
      attPctOf
    };
  }, [sessions, repFrom, repTo, students, studentStatsMap]);

  const exportReportCSV = () => {
    const rows = [
      [
        'Date',
        'Start',
        'End',
        'Batch',
        'Class type',
        'Instructor',
        'Vehicle',
        'Status',
        'Students',
        'Present',
        'Late',
        'Absent',
        'Km',
        'Remarks',
        'Cancel reason'
      ]
    ];
    reportsData.ss
      .slice()
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr) || mins(a.start) - mins(b.start))
      .forEach((s) => {
        const c = { P: 0, L: 0, A: 0 };
        s.studentIds.forEach((id) => {
          if (s.attendance[id]) c[s.attendance[id]]++;
        });
        rows.push([
          s.dateStr,
          s.start,
          s.end,
          s.batchName,
          s.classType,
          s.instructorName,
          s.vehicleLabel,
          sessionStatus(s),
          s.studentIds.length,
          c.P,
          c.L,
          c.A,
          reportsData.kmOf(s) || '',
          s.remarks || '',
          s.cancelReason || ''
        ]);
      });

    const blob = new Blob([`\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`], {
      type: 'text/csv;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BENZ-Class-Report-${repFrom}-to-${repTo}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Report CSV exported');
  };

  const weekDays = useMemo(() => [...Array(7)].map((_, i) => addDays(weekStart, i)), [weekStart]);

  return (
    <MainLayout>
      <Navbar title="Class Planning 360" />

      <div className="p-4 sm:p-6 space-y-4 max-w-[1550px] mx-auto">
        {loading && rawSchedules.length === 0 ? (
          <div className="py-20">
            <LoadingSpinner size="lg" text="Loading Class Planning 360..." />
          </div>
        ) : error ? (
          <ErrorMessage message={error} onRetry={fetchAll} />
        ) : (
          <>
            {/* Top Navigation Tabs & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-xs">
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['live', 'Live Board', Clock],
                  ['week', 'Week Plan', Calendar],
                  ['students', 'Students & Progress', Users],
                  ['reports', 'Reports', BarChart3]
                ].map(([id, label, Icon]) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                      tab === id
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'
                    }`}
                  >
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={fetchAll}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <RefreshCw size={14} /> Refresh
                </button>
                {isStaff && canAction('classes.schedule') && (
                  <button
                    onClick={() => openNewSession(curDate)}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                  >
                    <Plus size={15} /> Schedule Class
                  </button>
                )}
              </div>
            </div>

            {/* ================= LIVE BOARD ================= */}
            {tab === 'live' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  {/* Single Date vs Date Range Toggle */}
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-600 p-0.5 bg-slate-50 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setDateMode('single')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                        dateMode === 'single'
                          ? 'bg-slate-900 text-white dark:bg-indigo-600'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Single Date
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateMode('range')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                        dateMode === 'range'
                          ? 'bg-slate-900 text-white dark:bg-indigo-600'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Date Range
                    </button>
                  </div>

                  {dateMode === 'single' ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setCurDate(addDays(curDate, -1))}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-bold"
                      >
                        ‹
                      </button>
                      <input
                        type="date"
                        value={curDate}
                        onChange={(e) => e.target.value && setCurDate(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold"
                      />
                      <button
                        onClick={() => setCurDate(addDays(curDate, 1))}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-bold"
                      >
                        ›
                      </button>
                      {curDate !== todayStr() && (
                        <button
                          onClick={() => setCurDate(todayStr())}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-semibold"
                        >
                          Today
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">From</span>
                      <input
                        type="date"
                        value={rangeStart}
                        onChange={(e) => setRangeStart(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold"
                      />
                      <span className="text-[11px] font-semibold text-slate-500">To</span>
                      <input
                        type="date"
                        value={rangeEnd}
                        onChange={(e) => setRangeEnd(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setRangeStart(todayStr());
                          setRangeEnd(addDays(todayStr(), 6));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-semibold"
                      >
                        Next 7d
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const m = mondayOf(todayStr());
                          setRangeStart(m);
                          setRangeEnd(addDays(m, 6));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-semibold"
                      >
                        This Week
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 ml-auto items-center">
                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-600 p-0.5 bg-slate-50 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setLiveViewMode('grid')}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition ${
                          liveViewMode === 'grid'
                            ? 'bg-slate-900 text-white dark:bg-indigo-600'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <LayoutGrid size={13} /> Grid
                      </button>
                      <button
                        type="button"
                        onClick={() => setLiveViewMode('table')}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition ${
                          liveViewMode === 'table'
                            ? 'bg-slate-900 text-white dark:bg-indigo-600'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Table size={13} /> Table
                      </button>
                    </div>
                    <select
                      value={liveInstructor}
                      onChange={(e) => setLiveInstructor(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">All instructors</option>
                      {instructors.map((i) => (
                        <option key={i._id} value={String(i._id)}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={liveStatus}
                      onChange={(e) => setLiveStatus(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">All statuses</option>
                      {['Scheduled', 'Live', 'Completed', 'Overdue', 'Cancelled'].map((st) => (
                        <option key={st} value={st}>
                          {st === 'Overdue' ? 'Not closed' : st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {dateMode === 'range'
                      ? `${fmtDateL(rangeStart)} — ${fmtDateL(rangeEnd)}`
                      : fmtDateL(curDate)}
                  </h2>
                  {dateMode === 'range' ? (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black">
                      DATE RANGE
                    </span>
                  ) : (
                    curDate === todayStr() && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black">
                        TODAY
                      </span>
                    )
                  )}
                </div>

                {/* 6 KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {[
                    ['Sessions', liveKpis.activeSessions, 'text-slate-900 dark:text-white'],
                    ['Live now', liveKpis.liveCount, 'text-emerald-600'],
                    ['Completed', liveKpis.doneCount, 'text-slate-700 dark:text-slate-300'],
                    ['Not closed', liveKpis.overdueCount, 'text-amber-600'],
                    ['Students', liveKpis.studentsCount, 'text-blue-600'],
                    ['Attendance', liveKpis.attPct, 'text-indigo-600']
                  ].map(([label, val, cls]) => (
                    <div
                      key={label}
                      className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 border-t-4 border-t-indigo-600 rounded-xl p-3 shadow-xs"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {label}
                      </div>
                      <div className={`text-2xl font-black mt-0.5 tabular-nums ${cls}`}>{val}</div>
                    </div>
                  ))}
                </div>

                {/* Next Up Banner */}
                {nextUpSession && (
                  <div className="bg-gradient-to-r from-slate-900 to-indigo-700 text-white rounded-xl p-4 flex items-center gap-3 shadow-sm">
                    <div className="text-2xl">🚗</div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-indigo-200 font-bold">
                        NEXT UP · starts in{' '}
                        {(() => {
                          const d = mins(nextUpSession.start) - nowMins();
                          return `${d >= 60 ? `${Math.floor(d / 60)}h ` : ''}${d % 60} min`;
                        })()}
                      </div>
                      <div className="font-extrabold text-base">
                        {t12(nextUpSession.start)} · {nextUpSession.batchName}
                      </div>
                      <div className="text-xs text-indigo-100">
                        {nextUpSession.classType} · {nextUpSession.instructorName} ·{' '}
                        {nextUpSession.studentIds.length} students
                      </div>
                    </div>
                  </div>
                )}

                {/* Session Cards */}
                {liveList.length === 0 ? (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center text-sm text-slate-500 space-y-3">
                    <p>No classes planned for this date.</p>
                    {isStaff && (
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => openNewSession(curDate)}
                          className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold"
                        >
                          ＋ Schedule a class
                        </button>
                        <button
                          onClick={() => handleAutoPlan(curDate, curDate)}
                          className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                        >
                          ⚡ Auto-plan from batches
                        </button>
                      </div>
                    )}
                  </div>
                ) : liveViewMode === 'table' ? (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold uppercase text-slate-500">
                            <th className="py-2.5 px-3">Date &amp; Time</th>
                            <th className="py-2.5 px-3">Batch / Type</th>
                            <th className="py-2.5 px-3">Instructor</th>
                            <th className="py-2.5 px-3">Vehicle</th>
                            <th className="py-2.5 px-3">Students</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                          {liveList.map((s) => {
                            const st = sessionStatus(s);
                            const stCls =
                              st === 'Live'
                                ? 'bg-emerald-100 text-emerald-700'
                                : st === 'Completed'
                                ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                                : st === 'Cancelled'
                                ? 'bg-slate-100 text-slate-500'
                                : st === 'Overdue'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-700';
                            return (
                              <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-700/30">
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                                    {fmtDate(s.dateStr)}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    {t12(s.start)} – {t12(s.end)}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {s.batchName}
                                  </div>
                                  <div className="text-[11px] text-indigo-600 dark:text-indigo-400">
                                    {s.classType}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">{s.instructorName}</td>
                                <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px]">
                                  {s.vehicleLabel}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                                  {s.studentIds.length}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${stCls}`}>
                                    {st === 'Overdue' ? 'Not closed' : st}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {(st === 'Scheduled' || st === 'Overdue') && (
                                      <button
                                        onClick={() => handleStartSession(s)}
                                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                                      >
                                        Start
                                      </button>
                                    )}
                                    {st === 'Live' && canAction('classes.complete') && (
                                      <button
                                        onClick={() => openComplete(s)}
                                        className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold"
                                      >
                                        Complete
                                      </button>
                                    )}
                                    {st !== 'Cancelled' && (
                                      <button
                                        onClick={() => openAttendance(s)}
                                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-600 text-[11px] font-semibold"
                                      >
                                        Attendance
                                      </button>
                                    )}
                                    <button
                                      onClick={() => setDetailsModal(s)}
                                      className="px-2 py-1 rounded border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 text-[11px] font-semibold"
                                    >
                                      Details
                                    </button>
                                    {isSuperAdmin && (
                                      <button
                                        onClick={() => handleDeleteSession(s)}
                                        className="px-2 py-1 rounded border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 text-[11px] font-semibold"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {liveList.map((s) => {
                      const st = sessionStatus(s);
                      const conf =
                        st === 'Cancelled' || st === 'Completed' ? [] : findConflicts(s);
                      const counts = { P: 0, L: 0, A: 0, U: 0 };
                      s.studentIds.forEach((id) => {
                        const mk = s.attendance[id];
                        if (mk) counts[mk] = (counts[mk] || 0) + 1;
                        else counts.U++;
                      });

                      const borderCls =
                        st === 'Live'
                          ? 'border-l-emerald-500'
                          : st === 'Completed'
                          ? 'border-l-slate-400'
                          : st === 'Cancelled'
                          ? 'border-l-slate-300 opacity-65'
                          : st === 'Overdue'
                          ? 'border-l-amber-500'
                          : 'border-l-blue-500';

                      const liveSec =
                        st === 'Live' && s.startedAt
                          ? Math.max(0, Math.floor((tick - new Date(s.startedAt).getTime()) / 1000))
                          : 0;

                      return (
                        <div
                          key={s.id}
                          className={`bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 border-l-[5px] ${borderCls} rounded-xl p-4 shadow-xs space-y-2`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-base font-extrabold text-slate-900 dark:text-white">
                              {t12(s.start)}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                – {t12(s.end)}
                              </span>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                st === 'Live'
                                  ? 'bg-emerald-600 text-white animate-pulse'
                                  : st === 'Overdue'
                                  ? 'bg-amber-100 text-amber-800'
                                  : st === 'Completed'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-blue-50 text-blue-700'
                              }`}
                            >
                              {st === 'Overdue' ? 'Not closed' : st}
                            </span>
                          </div>

                          <div className="font-bold text-sm text-slate-900 dark:text-white">
                            {s.batchName} ·{' '}
                            <span className="text-indigo-600 dark:text-indigo-400">
                              {s.classType}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                            {dateMode === 'range' && (
                              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                📅 {fmtDate(s.dateStr)}
                              </span>
                            )}
                            <span>👤 {s.instructorName}</span>
                            <span>🚗 {s.vehicleLabel}</span>
                            <span>🎓 {s.studentIds.length} students</span>
                            {s.kmEnd != null && s.kmStart != null && (
                              <span className="font-semibold text-emerald-600">
                                {s.kmEnd - s.kmStart} km
                              </span>
                            )}
                          </div>

                          {s.remarks && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              📝 {s.remarks}
                            </div>
                          )}

                          {st === 'Live' && (
                            <div className="font-mono text-lg font-black text-emerald-600">
                              {pad(Math.floor(liveSec / 3600))}:{pad(Math.floor(liveSec / 60) % 60)}:
                              {pad(liveSec % 60)}
                            </div>
                          )}

                          {conf.length > 0 && (
                            <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs space-y-0.5">
                              {conf.map((c, idx) => (
                                <div key={idx}>⚠ {c}</div>
                              ))}
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {(st === 'Scheduled' || st === 'Overdue') && (
                              <>
                                <button
                                  onClick={() => handleStart(s)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                                >
                                  <Play size={12} /> Start
                                </button>
                                <button
                                  onClick={() => openAttendance(s)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                >
                                  ✔ Attendance
                                </button>
                                <button
                                  onClick={() => setRemindModal(s)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold flex items-center gap-1"
                                >
                                  <MessageCircle size={12} /> Remind
                                </button>
                                {isStaff && (
                                  <>
                                    <button
                                      onClick={() => openEditSession(s)}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                    >
                                      Edit
                                    </button>
                                    {canAction('classes.cancel') && (
                                      <button
                                        onClick={() => handleCancelSession(s)}
                                        className="px-2.5 py-1.5 rounded-lg text-red-600 text-xs font-semibold"
                                      >
                                        Cancel
                                      </button>
                                    )}
                                  </>
                                )}
                              </>
                            )}
                            {st === 'Live' && (
                              <>
                                <button
                                  onClick={() => openAttendance(s)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                >
                                  ✔ Attendance
                                </button>
                                {canAction('classes.complete') && (
                                  <button
                                    onClick={() => openComplete(s)}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1"
                                  >
                                    <Square size={11} /> Complete
                                  </button>
                                )}
                                {isStaff && (
                                  <button
                                    onClick={() => openEditSession(s)}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                  >
                                    Edit
                                  </button>
                                )}
                              </>
                            )}
                            {st === 'Completed' && (
                              <>
                                <button
                                  onClick={() => openAttendance(s)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                >
                                  Attendance
                                </button>
                                {isStaff && (
                                  <>
                                    <button
                                      onClick={() => handleCopyNextWeek(s)}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold flex items-center gap-1"
                                    >
                                      <Copy size={12} /> Copy to next week
                                    </button>
                                    <button
                                      onClick={() => openEditSession(s)}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                    >
                                      Edit
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                            {st === 'Cancelled' && isStaff && (
                              <>
                                <button
                                  onClick={() => handleRestoreSession(s)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                                >
                                  Restore
                                </button>
                                {isAdmin && !isSuperAdmin && (
                                  <button
                                    onClick={() => handleDeleteSession(s)}
                                    className="px-2.5 py-1.5 rounded-lg text-red-600 text-xs font-semibold"
                                  >
                                    Delete
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              onClick={() => setDetailsModal(s)}
                              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 text-xs font-semibold"
                            >
                              Details
                            </button>
                            {isSuperAdmin && (
                              <button
                                onClick={() => handleDeleteSession(s)}
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 text-xs font-semibold flex items-center gap-1"
                              >
                                <Trash2 size={12} /> Delete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ================= WEEK PLAN ================= */}
            {tab === 'week' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setWeekStart(addDays(weekStart, -7))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                    >
                      ‹ Prev
                    </button>
                    <button
                      onClick={() => setWeekStart(mondayOf(todayStr()))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                    >
                      This week
                    </button>
                    <button
                      onClick={() => setWeekStart(addDays(weekStart, 7))}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                    >
                      Next ›
                    </button>
                  </div>
                  {isStaff && (
                    <button
                      onClick={() => handleAutoPlan(weekDays[0], weekDays[6])}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Zap size={14} className="text-lime-400" /> Auto-plan week from batches
                    </button>
                  )}
                </div>

                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {fmtDate(weekDays[0])} – {fmtDate(weekDays[6])}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
                  {weekDays.map((d) => {
                    const daySessions = sessions
                      .filter((s) => s.dateStr === d)
                      .sort((a, b) => mins(a.start) - mins(b.start));
                    const isToday = d === todayStr();
                    return (
                      <div
                        key={d}
                        className={`bg-white dark:bg-slate-800 border rounded-xl p-3 min-h-[160px] space-y-2 ${
                          isToday
                            ? 'border-red-500 ring-1 ring-red-500/40'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className={isToday ? 'text-red-600' : 'text-slate-800 dark:text-white'}>
                            {fmtDate(d)}
                          </span>
                          {isStaff && (
                            <button
                              onClick={() => openNewSession(d)}
                              className="text-indigo-600 hover:underline font-semibold"
                            >
                              ＋ Add
                            </button>
                          )}
                        </div>
                        {daySessions.length === 0 ? (
                          <div className="text-[11px] text-slate-400 pt-2">No classes</div>
                        ) : (
                          daySessions.map((s) => {
                            const st = sessionStatus(s);
                            const hasClash =
                              st !== 'Cancelled' &&
                              st !== 'Completed' &&
                              findConflicts(s).length > 0;
                            return (
                              <button
                                key={s.id}
                                onClick={() => {
                                  setCurDate(s.dateStr);
                                  setTab('live');
                                }}
                                className={`w-full text-left p-2 rounded-lg bg-slate-50 dark:bg-slate-900/50 border-l-4 text-[11px] space-y-0.5 hover:bg-slate-100 dark:hover:bg-slate-700/50 ${
                                  st === 'Live'
                                    ? 'border-l-emerald-500'
                                    : st === 'Overdue'
                                    ? 'border-l-amber-500'
                                    : st === 'Cancelled'
                                    ? 'border-l-slate-300 opacity-55 line-through'
                                    : 'border-l-blue-500'
                                }`}
                              >
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {t12(s.start)} · {s.batchName}
                                </div>
                                <div className="text-slate-500">
                                  {s.classType} · {s.instructorName} · 🎓{s.studentIds.length}
                                  {hasClash && (
                                    <span className="ml-1 px-1 py-0.5 rounded bg-red-100 text-red-700 font-bold">
                                      clash
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ================= STUDENTS & PROGRESS ================= */}
            {tab === 'students' && (
              <div className="space-y-4">
                {dataIssues.length > 0 && (
                  <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-xl p-3 flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle size={15} /> Data health: {dataIssues.length} issue(s) detected
                    </span>
                    <button
                      onClick={() => setStuFilter('issues')}
                      className="px-3 py-1 rounded-lg bg-amber-200/70 text-amber-900 font-bold"
                    >
                      Filter issues
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  <input
                    type="text"
                    value={stuQ}
                    onChange={(e) => setStuQ(e.target.value)}
                    placeholder="Search name, ID, phone..."
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                  />
                  <select
                    value={stuBatch}
                    onChange={(e) => setStuBatch(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">All batches</option>
                    {batches.map((b) => (
                      <option key={b._id} value={String(b._id)}>
                        {b.name || b.batchName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['all', 'All'],
                    ['active', 'Active'],
                    ['risk', 'Needs attention'],
                    ['near', 'Near completion (20+ eq)'],
                    ['issues', 'Data issues']
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      onClick={() => setStuFilter(k)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                        stuFilter === k
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredStudents.slice(0, 60).map((s) => {
                    const sid = String(s._id);
                    const st = studentStatsMap.get(sid) || {
                      done: 0,
                      A: 0,
                      last: null,
                      booked: 0,
                      km: 0,
                      H: 0,
                      eq: 0
                    };
                    const bObj = batchMap.get(String(s.batch));
                    const bName = bObj?.name || bObj?.batchName || 'No batch';
                    const eqPct = Math.min(100, (st.eq / 25) * 100);

                    return (
                      <div
                        key={sid}
                        onClick={() => setStudentModal(s)}
                        className="cursor-pointer bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 hover:border-indigo-500 transition space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm text-slate-900 dark:text-white">
                              {s.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {s.studentId} · {getPhone(s) || 'no phone'} · {bName}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              {st.done} attended
                            </div>
                            {st.A >= 2 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                {st.A} absent
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span>
                              {Number(st.km).toFixed(1)} km · {st.H} H
                            </span>
                            <span className="text-indigo-600">
                              {Number(st.eq).toFixed(2)} / 25 equivalents
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600"
                              style={{ width: `${eqPct}%` }}
                            />
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Last class: {st.last ? fmtDate(st.last) : '—'} · Upcoming booked:{' '}
                            {st.booked}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ================= REPORTS ================= */}
            {tab === 'reports' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end gap-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">From</label>
                    <input
                      type="date"
                      value={repFrom}
                      onChange={(e) => setRepFrom(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">To</label>
                    <input
                      type="date"
                      value={repTo}
                      onChange={(e) => setRepTo(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        const t = todayStr();
                        setRepFrom(t);
                        setRepTo(t);
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                    >
                      Today
                    </button>
                    <button
                      onClick={() => {
                        const m = mondayOf(todayStr());
                        setRepFrom(m);
                        setRepTo(addDays(m, 6));
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                    >
                      This week
                    </button>
                    <button
                      onClick={() => {
                        const t = todayStr();
                        setRepFrom(`${t.slice(0, 8)}01`);
                        setRepTo(t);
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
                    >
                      This month
                    </button>
                  </div>
                  <button
                    onClick={exportReportCSV}
                    className="ml-auto px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download size={14} /> Export report CSV
                  </button>
                </div>

                {/* 6 KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {[
                    ['Planned', reportsData.plannedCount, 'text-slate-900 dark:text-white'],
                    ['Completed', reportsData.done.length, 'text-emerald-600'],
                    ['Cancelled', reportsData.cancelled.length, 'text-red-600'],
                    ['Not closed', reportsData.overdue.length, 'text-amber-600'],
                    ['Training hrs', reportsData.totalHrs.toFixed(1), 'text-blue-600'],
                    ['Attendance', reportsData.attPct, 'text-indigo-600']
                  ].map(([l, v, cls]) => (
                    <div
                      key={l}
                      className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3"
                    >
                      <div className="text-[10px] font-bold uppercase text-slate-500">{l}</div>
                      <div className={`text-2xl font-black mt-0.5 tabular-nums ${cls}`}>{v}</div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Instructor Workload */}
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                    <h3 className="font-bold text-sm mb-2">Instructor workload</h3>
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2">Instructor</th>
                          <th className="py-2">Classes</th>
                          <th className="py-2">Hours</th>
                          <th className="py-2">Attendance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {reportsData.byInstructor.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-4 text-slate-400">
                              No completed classes in range
                            </td>
                          </tr>
                        ) : (
                          reportsData.byInstructor.map(([name, arr]) => (
                            <tr key={name}>
                              <td className="py-2 font-semibold">{name}</td>
                              <td className="py-2">{arr.length}</td>
                              <td className="py-2">
                                {arr.reduce((x, s) => x + reportsData.hrsOf(s), 0).toFixed(1)}
                              </td>
                              <td className="py-2">{reportsData.attPctOf(arr)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Vehicle Usage */}
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                    <h3 className="font-bold text-sm mb-2">Vehicle usage ({reportsData.totalKm} km)</h3>
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2">Vehicle</th>
                          <th className="py-2">Classes</th>
                          <th className="py-2">Km logged</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {reportsData.byVehicle.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-4 text-slate-400">
                              No vehicle logs in range
                            </td>
                          </tr>
                        ) : (
                          reportsData.byVehicle.map(([name, arr]) => (
                            <tr key={name}>
                              <td className="py-2 font-semibold">{name}</td>
                              <td className="py-2">{arr.length}</td>
                              <td className="py-2">
                                {arr.reduce((x, s) => x + reportsData.kmOf(s), 0)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Batch Performance */}
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                    <h3 className="font-bold text-sm mb-2">Batch performance</h3>
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2">Batch</th>
                          <th className="py-2">Planned</th>
                          <th className="py-2">Done</th>
                          <th className="py-2">Attendance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {reportsData.byBatch.map(([name, arr]) => (
                          <tr key={name}>
                            <td className="py-2 font-semibold">{name}</td>
                            <td className="py-2">
                              {arr.filter((s) => s.status !== 'Cancelled').length}
                            </td>
                            <td className="py-2">
                              {arr.filter((s) => sessionStatus(s) === 'Completed').length}
                            </td>
                            <td className="py-2">
                              {reportsData.attPctOf(
                                arr.filter((s) => sessionStatus(s) === 'Completed')
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Students Needing Attention */}
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                    <h3 className="font-bold text-sm mb-2">
                      Students needing attention ({reportsData.risk.length})
                    </h3>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700 text-xs">
                      {reportsData.risk.slice(0, 40).map(({ s, st }) => (
                        <div key={s._id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">{s.fullName}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.studentId} · {batchMap.get(String(s.batch))?.name || 'No batch'}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            {st.A >= 2 && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold">
                                {st.A} absent
                              </span>
                            )}
                            {!st.booked && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                                no class booked
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ================= SCHEDULE / EDIT MODAL ================= */}
      {sessionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {sessionModal.id ? 'Edit Class Session' : 'Schedule New Driving Class Session'}
              </h3>
              <button onClick={() => setSessionModal(null)} className="p-1 text-slate-500">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
              <div>
                <label className="block font-bold mb-1">
                  Select Batch <span className="font-normal text-slate-400">(Optional — leave empty for individual students)</span>
                </label>
                <select
                  value={sessionModal.batchId}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const b = batchMap.get(bId);
                    const parsed = parseTimeSlot(b?.timeSlot);
                    const matchedInst = instructors.find(
                      (i) =>
                        (b?.instructorRef && String(i._id) === String(b.instructorRef)) ||
                        i.name?.toLowerCase() === String(b?.instructor || '').toLowerCase()
                    );
                    const matchedVeh = vehicles.find(
                      (v) =>
                        (b?.vehicleRef && String(v._id) === String(b.vehicleRef)) ||
                        v.vehicleNumber?.toLowerCase() === String(b?.vehicleNo || '').toLowerCase()
                    );
                    const batchStus = !sessionModal.id
                      ? b
                        ? students
                            .filter(
                              (st) =>
                                String(st.batch?._id || st.batch || '') === bId &&
                                !st.courseCompleted &&
                                st.currentStatus !== 'Dropped'
                            )
                            .map((st) => String(st._id))
                        : []
                      : sessionModal.studentIds;

                    setSessionModal({
                      ...sessionModal,
                      batchId: bId,
                      start: b ? to24h(b?.startTime, parsed.start) : sessionModal.start,
                      end: b ? to24h(b?.endTime, parsed.end) : sessionModal.end,
                      instructorId: matchedInst ? String(matchedInst._id) : sessionModal.instructorId,
                      vehicleId: matchedVeh ? String(matchedVeh._id) : sessionModal.vehicleId,
                      studentIds: batchStus,
                      batchOnly: Boolean(bId)
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                >
                  <option value="">— No Batch / Individual Students —</option>
                  {batches.map((b) => (
                    <option key={b._id} value={String(b._id)}>
                      {b.name || b.batchName} ({b.session || 'General'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Date *</label>
                  <input
                    type="date"
                    value={sessionModal.dateStr}
                    onChange={(e) => setSessionModal({ ...sessionModal, dateStr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Class Type *</label>
                  <select
                    value={sessionModal.classType}
                    onChange={(e) =>
                      setSessionModal({ ...sessionModal, classType: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  >
                    {CLASS_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Start *</label>
                  <input
                    type="time"
                    value={sessionModal.start}
                    onChange={(e) => setSessionModal({ ...sessionModal, start: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">End *</label>
                  <input
                    type="time"
                    value={sessionModal.end}
                    onChange={(e) => setSessionModal({ ...sessionModal, end: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Instructor</label>
                  <select
                    value={sessionModal.instructorId}
                    onChange={(e) =>
                      setSessionModal({ ...sessionModal, instructorId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  >
                    <option value="">— None —</option>
                    {instructors.map((i) => (
                      <option key={i._id} value={String(i._id)}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Vehicle</label>
                  <select
                    value={sessionModal.vehicleId}
                    onChange={(e) =>
                      setSessionModal({ ...sessionModal, vehicleId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  >
                    <option value="">— None —</option>
                    {vehicles.map((v) => (
                      <option key={v._id} value={String(v._id)}>
                        {v.vehicleNumber} ({v.model})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Assigned Students */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold">
                    Assigned Students ({sessionModal.studentIds.length} selected)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSessionModal({ ...sessionModal, studentIds: [] })}
                    className="text-red-600 hover:underline font-semibold"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="text"
                    placeholder="Search student..."
                    value={sessionModal.searchQ}
                    onChange={(e) => setSessionModal({ ...sessionModal, searchQ: e.target.value })}
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                  <label className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={sessionModal.batchOnly}
                      onChange={(e) =>
                        setSessionModal({ ...sessionModal, batchOnly: e.target.checked })
                      }
                    />
                    Batch only
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-2 border border-slate-200 dark:border-slate-700 rounded-lg">
                  {students
                    .filter((st) => {
                      const sid = String(st._id);
                      if (
                        sessionModal.batchOnly &&
                        sessionModal.batchId &&
                        String(st.batch?._id || st.batch || '') !== sessionModal.batchId &&
                        !sessionModal.studentIds.includes(sid)
                      ) {
                        return false;
                      }
                      const q = sessionModal.searchQ.trim().toLowerCase();
                      if (
                        q &&
                        !`${st.fullName} ${st.studentId} ${getPhone(st)}`.toLowerCase().includes(q)
                      ) {
                        return false;
                      }
                      return true;
                    })
                    .slice(0, 80)
                    .map((st) => {
                      const sid = String(st._id);
                      const checked = sessionModal.studentIds.includes(sid);
                      return (
                        <label
                          key={sid}
                          className={`flex items-start gap-2 p-2 rounded-lg cursor-pointer ${
                            checked
                              ? 'bg-indigo-50 dark:bg-indigo-950/50 ring-1 ring-indigo-500'
                              : 'bg-slate-50 dark:bg-slate-900/40'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...sessionModal.studentIds, sid]
                                : sessionModal.studentIds.filter((x) => x !== sid);
                              setSessionModal({ ...sessionModal, studentIds: next });
                            }}
                          />
                          <div>
                            <div className="font-semibold">{st.fullName}</div>
                            <div className="text-[10px] text-slate-500">
                              {st.studentId} · {getPhone(st) || 'no phone'}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Remarks / Lesson Focus</label>
                <input
                  type="text"
                  value={sessionModal.remarks}
                  onChange={(e) => setSessionModal({ ...sessionModal, remarks: e.target.value })}
                  placeholder="e.g. Reverse H parking, slope driving"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                />
              </div>

              {!sessionModal.id && (
                <div>
                  <label className="block font-bold mb-1">Repeat</label>
                  <select
                    value={sessionModal.repeat}
                    onChange={(e) => setSessionModal({ ...sessionModal, repeat: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  >
                    <option value="0">Once only</option>
                    <option value="w4">Same weekday · next 4 weeks</option>
                    <option value="w8">Same weekday · next 8 weeks</option>
                  </select>
                </div>
              )}

              {(() => {
                const conf = findConflicts(sessionModal);
                return conf.length ? (
                  <div className="p-2.5 rounded-lg bg-red-50 text-red-700 font-semibold space-y-0.5">
                    {conf.map((c, i) => (
                      <div key={i}>⚠ {c}</div>
                    ))}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                    ✓ No instructor / vehicle / student clash
                  </div>
                );
              })()}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                onClick={() => setSessionModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={saveSessionModal}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save to Schedule'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= ATTENDANCE MODAL ================= */}
      {attModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-bold text-sm">Attendance · {attModal.session.batchName}</h3>
              <button onClick={() => setAttModal(null)} className="p-1 text-slate-500">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs flex-1">
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    const next = {};
                    attModal.session.studentIds.forEach((id) => {
                      next[id] = 'P';
                    });
                    setAttModal({ ...attModal, attendance: next });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                >
                  All Present
                </button>
                <button
                  onClick={() => setAttModal({ ...attModal, attendance: {} })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 font-semibold"
                >
                  Clear all
                </button>
              </div>
              {attModal.session.studentIds.map((sid) => {
                const st = stuMap.get(sid);
                const mark = attModal.attendance[sid];
                return (
                  <div
                    key={sid}
                    className="py-2.5 border-b border-slate-100 dark:border-slate-700 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold">{st?.fullName || sid}</div>
                        <div className="text-[11px] text-slate-500">{st?.studentId}</div>
                      </div>
                      <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-600">
                        {['P', 'L', 'A'].map((k) => (
                          <button
                            key={k}
                            onClick={() => {
                              const next = { ...attModal.attendance };
                              if (next[sid] === k) delete next[sid];
                              else next[sid] = k;
                              setAttModal({ ...attModal, attendance: next });
                            }}
                            className={`px-3 py-1.5 font-bold ${
                              mark === k
                                ? k === 'P'
                                  ? 'bg-emerald-600 text-white'
                                  : k === 'L'
                                  ? 'bg-amber-500 text-slate-900'
                                  : 'bg-red-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-900 text-slate-600'
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={attModal.studentNotes[sid] || ''}
                      onChange={(e) =>
                        setAttModal({
                          ...attModal,
                          studentNotes: { ...attModal.studentNotes, [sid]: e.target.value }
                        })
                      }
                      placeholder="Progress note (e.g. clutch control improving)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                onClick={() => setAttModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={saveAttendanceModal}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold"
              >
                {saving ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= COMPLETE CLASS MODAL ================= */}
      {completeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-bold text-sm">Complete Class</h3>
              <button onClick={() => setCompleteModal(null)} className="p-1 text-slate-500">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="text-slate-500">
                {completeModal.session.batchName} · {fmtDate(completeModal.session.dateStr)} ·{' '}
                {t12(completeModal.session.start)}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Odometer start (km)</label>
                  <input
                    type="number"
                    value={completeModal.kmStart}
                    onChange={(e) =>
                      setCompleteModal({ ...completeModal, kmStart: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Odometer end (km)</label>
                  <input
                    type="number"
                    value={completeModal.kmEnd}
                    onChange={(e) =>
                      setCompleteModal({ ...completeModal, kmEnd: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Class summary (optional)</label>
                <input
                  type="text"
                  value={completeModal.summary}
                  onChange={(e) =>
                    setCompleteModal({ ...completeModal, summary: e.target.value })
                  }
                  placeholder="What was covered"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900"
                />
              </div>
              {(() => {
                const unmarked = completeModal.session.studentIds.filter(
                  (id) => !completeModal.session.attendance[id]
                );
                return unmarked.length ? (
                  <div className="p-2.5 rounded-lg bg-amber-50 text-amber-800 space-y-2">
                    <div>{unmarked.length} student(s) not marked yet.</div>
                    <label className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={completeModal.markUnmarkedAbsent}
                        onChange={(e) =>
                          setCompleteModal({
                            ...completeModal,
                            markUnmarkedAbsent: e.target.checked
                          })
                        }
                      />
                      Mark unmarked students Absent
                    </label>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                    ✓ Attendance complete for all students
                  </div>
                );
              })()}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                onClick={() => {
                  const s = completeModal.session;
                  setCompleteModal(null);
                  openAttendance(s);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold mr-auto"
              >
                Open attendance
              </button>
              <button
                disabled={saving}
                onClick={submitCompleteModal}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold"
              >
                {saving ? 'Completing...' : '■ Complete class'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= WHATSAPP REMIND MODAL ================= */}
      {remindModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-bold text-sm">Send Class Reminders</h3>
              <button onClick={() => setRemindModal(null)} className="p-1 text-slate-500">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2 text-xs">
              {remindModal.studentIds.map((sid) => {
                const st = stuMap.get(sid);
                if (!st) return null;
                const phoneVal = getPhone(st);
                const ph = normPhone(phoneVal);
                const text = DEFAULT_REMIND_TEMPLATE.replace(/\{name\}/g, st.fullName)
                  .replace(/\{type\}/g, remindModal.classType)
                  .replace(/\{date\}/g, fmtDate(remindModal.dateStr))
                  .replace(/\{time\}/g, t12(remindModal.start))
                  .replace(/\{instructor\}/g, remindModal.instructorName);

                return (
                  <div
                    key={sid}
                    className="py-2 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold">{st.fullName}</div>
                      <div className="text-[11px] text-slate-500">{phoneVal || 'No phone'}</div>
                    </div>
                    {ph.length === 10 ? (
                      <a
                        href={`https://wa.me/91${ph}?text=${encodeURIComponent(text)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        WhatsApp
                      </a>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                        No valid phone
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= STUDENT DETAIL MODAL ================= */}
      {studentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">{studentModal.fullName}</h3>
                <div className="text-[11px] text-slate-500">{studentModal.studentId}</div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to={`/students/${studentModal._id}`}
                  target="_blank"
                  className="text-xs font-bold text-indigo-600 flex items-center gap-1"
                >
                  Student 360° <ExternalLink size={12} />
                </Link>
                <button onClick={() => setStudentModal(null)} className="p-1 text-slate-500">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {(() => {
                const sid = String(studentModal._id);
                const st = studentStatsMap.get(sid) || { P: 0, L: 0, A: 0, done: 0 };
                const hist = sessions
                  .filter((x) => x.studentIds.includes(sid))
                  .sort((a, b) => b.dateStr.localeCompare(a.dateStr) || mins(b.start) - mins(a.start));
                return (
                  <>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        ['Attended', st.done, 'text-slate-900 dark:text-white'],
                        ['Present', st.P, 'text-emerald-600'],
                        ['Late', st.L, 'text-amber-600'],
                        ['Absent', st.A, 'text-red-600']
                      ].map(([l, v, c]) => (
                        <div
                          key={l}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 text-center"
                        >
                          <div className="text-[10px] font-bold uppercase text-slate-500">{l}</div>
                          <div className={`text-lg font-black ${c}`}>{v}</div>
                        </div>
                      ))}
                    </div>
                    <div className="font-bold uppercase text-[11px] text-slate-500 pt-2">
                      Session History ({hist.length})
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-700">
                      {hist.map((x) => {
                        const a = x.attendance[sid];
                        const stLbl = sessionStatus(x);
                        return (
                          <div key={x.id} className="py-2 flex items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold">
                                {fmtDate(x.dateStr)} · {t12(x.start)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {x.classType} · {x.instructorName}
                                {x.studentNotes[sid] ? ` · 📝 ${x.studentNotes[sid]}` : ''}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-bold">
                              {stLbl === 'Completed' ? a || '—' : stLbl}
                            </span>
                          </div>
                        );
                      })}
                      {hist.length === 0 && (
                        <div className="py-4 text-slate-400">No scheduled sessions yet.</div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ================= SESSION DETAILS MODAL (TIMING & ATTENDANCE) ================= */}
      {detailsModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailsModal(null)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full shadow-2xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Session Details</h3>
                <p className="text-[11px] text-slate-500">
                  {detailsModal.batchName} · {fmtDate(detailsModal.dateStr)} · {t12(detailsModal.start)} – {t12(detailsModal.end)}
                </p>
              </div>
              <button onClick={() => setDetailsModal(null)} className="p-1 text-slate-500 hover:text-slate-800">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Actual Timing */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px]">Actual Timing</h4>
                {detailsModal.startedAt ? (
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Started</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                        {new Date(detailsModal.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Completed</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                        {detailsModal.endedAt
                          ? new Date(detailsModal.endedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : 'In Progress'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Duration</span>
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {detailsModal.endedAt
                          ? `${Math.max(0, Math.round((new Date(detailsModal.endedAt) - new Date(detailsModal.startedAt)) / 60000))} min`
                          : 'Live'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-500">Not started yet.</p>
                )}
              </div>

              {/* Attendance Details */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px]">
                    Attendance ({detailsModal.studentIds.length})
                  </h4>
                  {(() => {
                    const c = attCounts(detailsModal);
                    return (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">P {c.P}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">L {c.L}</span>
                        <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700">A {c.A}</span>
                        {c.U > 0 && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">U {c.U}</span>}
                      </div>
                    );
                  })()}
                </div>
                {detailsModal.studentIds.length === 0 ? (
                  <p className="text-slate-500">No students assigned to this session.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl">
                    {detailsModal.studentIds.map((stId) => {
                      const stu = stuMap.get(stId);
                      const status = detailsModal.attendance?.[stId] || 'Unmarked';
                      return (
                        <div key={stId} className="px-3 py-2 flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {stu?.fullName || stId}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              status === 'P'
                                ? 'bg-emerald-100 text-emerald-700'
                                : status === 'L'
                                ? 'bg-amber-100 text-amber-700'
                                : status === 'A'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {status === 'P' ? 'Present' : status === 'L' ? 'Late' : status === 'A' ? 'Absent' : 'Unmarked'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            {isSuperAdmin && (
              <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex justify-end">
                <button
                  onClick={async () => {
                    const target = detailsModal;
                    await handleDeleteSession(target);
                    setDetailsModal(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Trash2 size={13} /> Delete Session
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </MainLayout>
  );
};

export default ClassPlanningPage;
