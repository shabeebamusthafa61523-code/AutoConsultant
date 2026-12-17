import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MainLayout from '../../layouts/MainLayout';
import Navbar from '../../components/Navbar';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import { useAuth } from '../../context/AuthContext';
import { getStudents, createStudent, updateStudent } from '../../services/studentService';
import {
  getClasses,
  createClass,
  voidClass,
  getSchedules,
  createSchedule,
  updateSchedule,
  startScheduleSession,
  completeSchedule
} from '../../services/classService';
import { createExpense } from '../../services/expenseService';
import { getVehicles } from '../../services/vehicleService';
import { getInstructors } from '../../services/instructorService';
import { getBatches } from '../../services/batchService';
import {
  Users,
  CalendarCheck,
  ClipboardList,
  BarChart3,
  Plus,
  Car,
  Fuel,
  Search,
  CheckCircle2,
  Ban,
  SlidersHorizontal,
  History,
  Bell
} from 'lucide-react';

const todayISO = () => new Date().toISOString().split('T')[0];

const InstructorOSPage = () => {
  const { user, canAction } = useAuth();
  const isStaff = ['Superadmin', 'Admin', 'Manager', 'Staff'].includes(user?.role);
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'students');

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && ['students', 'daily-log', 'class-plan', 'class-history', 'reports'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const [batches, setBatches] = useState([]);
  const [selectedInstructorId, setSelectedInstructorId] = useState('all');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [progressFilter, setProgressFilter] = useState('all');
  const [logDate, setLogDate] = useState(todayISO());
  const [onlyMine, setOnlyMine] = useState(!['Superadmin', 'Admin', 'Manager', 'Staff'].includes(user?.role));
  const [historySearch, setHistorySearch] = useState('');

  // Modals
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [addProfileOpen, setAddProfileOpen] = useState(false);
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [fuelOpen, setFuelOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [assignedAlertOpen, setAssignedAlertOpen] = useState(false);
  const [ackScheduleIds, setAckScheduleIds] = useState(() => {
    try {
      const raw = sessionStorage.getItem(`benz_ack_schedules_${user?._id || 'anon'}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Forms
  const [profileForm, setProfileForm] = useState({
    fullName: '',
    primaryMobile: '',
    vehicleType: '4 Wheeler',
    notes: ''
  });
  const [classForm, setClassForm] = useState({
    student: '',
    classDate: todayISO(),
    timeSlot: '07:00 AM - 08:30 AM',
    status: 'Completed',
    trainingType: 'Road Driving',
    km: 5,
    hPracticeCount: 0,
    hours: 1,
    vehicleNo: '',
    notes: ''
  });
  const [fuelForm, setFuelForm] = useState({
    amount: '',
    vehicleNo: '',
    date: todayISO(),
    notes: ''
  });
  const [overrideTarget, setOverrideTarget] = useState('25');

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      const [stuRes, clsRes, schRes, vehRes, insRes, batRes] = await Promise.all([
        getStudents({ limit: 'all' }),
        getClasses({ all: 'true' }),
        getSchedules({ all: 'true' }).catch(() => []),
        getVehicles({ all: 'true' }).catch(() => []),
        isStaff ? getInstructors({ all: 'true' }).catch(() => []) : Promise.resolve([]),
        isStaff ? getBatches({ all: 'true' }).catch(() => []) : Promise.resolve([])
      ]);

      const stuList = Array.isArray(stuRes) ? stuRes : stuRes?.students || [];
      const clsList = Array.isArray(clsRes) ? clsRes : clsRes?.classes || [];
      const schList = Array.isArray(schRes) ? schRes : schRes?.schedules || [];
      const vehList = Array.isArray(vehRes) ? vehRes : vehRes?.vehicles || [];
      const insList = Array.isArray(insRes) ? insRes : insRes?.instructors || insRes?.data || [];
      const batList = Array.isArray(batRes) ? batRes : batRes?.batches || batRes?.data || [];

      setStudents(stuList);
      setClasses(clsList);
      setSchedules(schList);
      setVehicles(vehList);
      setInstructors(insList);
      setBatches(batList);
    } catch (err) {
      setError(err.message || 'Failed to load Instructor Class OS data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Poll schedules every 15s and on window focus for Instructor so newly assigned classes pop up automatically
  useEffect(() => {
    if (isStaff || user?.role !== 'Instructor') return undefined;
    const refreshSchedulesOnly = async () => {
      try {
        const schRes = await getSchedules({ all: 'true' });
        const schList = Array.isArray(schRes) ? schRes : schRes?.schedules || [];
        setSchedules(schList);
      } catch {
        // ignore silent poll errors
      }
    };
    const timer = setInterval(refreshSchedulesOnly, 15000);
    window.addEventListener('focus', refreshSchedulesOnly);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshSchedulesOnly);
    };
  }, [isStaff, user?.role]);

  const selectedInstructor = useMemo(() => {
    if (!isStaff || selectedInstructorId === 'all') return null;
    return instructors.find((i) => String(i._id) === String(selectedInstructorId)) || null;
  }, [isStaff, selectedInstructorId, instructors]);

  const instructorBatchIds = useMemo(() => {
    if (!selectedInstructor) return null;
    const targetName = String(selectedInstructor.name || '').toLowerCase();
    return new Set(
      batches
        .filter(
          (b) =>
            String(b.instructorRef?._id || b.instructorRef || '') === String(selectedInstructor._id) ||
            String(b.instructor || '').toLowerCase() === targetName
        )
        .map((b) => String(b._id))
    );
  }, [selectedInstructor, batches]);

  const visibleSchedules = useMemo(() => {
    if (selectedInstructor) {
      const targetName = String(selectedInstructor.name || '').toLowerCase();
      return schedules.filter(
        (sch) =>
          String(sch.instructorRef?._id || sch.instructorRef || '') === String(selectedInstructor._id) ||
          String(sch.instructor || '').toLowerCase() === targetName
      );
    }
    if (!isStaff && user?.role === 'Instructor') {
      const uRef = user.instructorRef ? String(user.instructorRef) : '';
      const uName = String(user.name || '').trim().toLowerCase();
      return schedules.filter((sch) => {
        const sRef = String(sch.instructorRef?._id || sch.instructorRef || '');
        const sName = String(sch.instructor || '').trim().toLowerCase();
        return (uRef && sRef === uRef) || (uName && sName === uName);
      });
    }
    return schedules;
  }, [schedules, selectedInstructor, isStaff, user]);

  const activeClassPlans = useMemo(() => {
    return visibleSchedules.filter(
      (sch) => sch.status !== 'Completed' && sch.status !== 'Cancelled' && sch.state !== 'Voided'
    );
  }, [visibleSchedules]);

  const unseenAssignedSchedules = useMemo(() => {
    return activeClassPlans.filter((sch) => !ackScheduleIds.includes(String(sch._id)));
  }, [activeClassPlans, ackScheduleIds]);

  useEffect(() => {
    if (!isStaff && !loading && unseenAssignedSchedules.length > 0) {
      setAssignedAlertOpen(true);
    } else if (unseenAssignedSchedules.length === 0) {
      setAssignedAlertOpen(false);
    }
  }, [isStaff, loading, unseenAssignedSchedules.length]);

  const dismissAssignedAlert = (goToClassPlan = false) => {
    const ids = Array.from(new Set([...ackScheduleIds, ...unseenAssignedSchedules.map((s) => String(s._id))]));
    setAckScheduleIds(ids);
    try {
      sessionStorage.setItem(`benz_ack_schedules_${user?._id || 'anon'}`, JSON.stringify(ids));
    } catch {
      // ignore storage errors
    }
    setAssignedAlertOpen(false);
    if (goToClassPlan) setActiveTab('class-plan');
  };

  const scopedStudents = useMemo(() => {
    if (!selectedInstructor) return students;
    const targetName = String(selectedInstructor.name || '').toLowerCase();
    const classStudentIds = new Set(
      classes
        .filter(
          (c) =>
            String(c.instructorRef?._id || c.instructorRef || '') === String(selectedInstructor._id) ||
            String(c.instructor || '').toLowerCase() === targetName
        )
        .map((c) => String(c.student?._id || c.student || ''))
    );

    const scheduledStudentIds = new Set();
    visibleSchedules.forEach((sch) => {
      if (sch.status === 'Cancelled' || sch.state === 'Voided') return;
      if (sch.student) scheduledStudentIds.add(String(sch.student?._id || sch.student));
      if (Array.isArray(sch.students)) {
        sch.students.forEach((st) => {
          if (st) scheduledStudentIds.add(String(st?._id || st));
        });
      }
    });

    return students.filter((s) => {
      const bId = String(s.batch?._id || s.batch || '');
      const insId = String(s.assignedInstructor?._id || s.assignedInstructor || '');
      return (
        insId === String(selectedInstructor._id) ||
        (instructorBatchIds && instructorBatchIds.has(bId)) ||
        classStudentIds.has(String(s._id)) ||
        scheduledStudentIds.has(String(s._id))
      );
    });
  }, [students, selectedInstructor, instructorBatchIds, classes, visibleSchedules]);

  const filteredStudents = useMemo(() => {
    return scopedStudents.filter((s) => {
      const q = searchTerm.trim().toLowerCase();
      if (q) {
        const hay = `${s.fullName || ''} ${s.primaryMobile || ''} ${s.studentId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const status = s.trainingProgress?.status || 'Not Started';
      if (progressFilter !== 'all' && status !== progressFilter) return false;
      return true;
    });
  }, [scopedStudents, searchTerm, progressFilter]);

  const filteredLogs = useMemo(() => {
    return classes.filter((c) => {
      if (logDate) {
        const d = c.classDate ? new Date(c.classDate).toISOString().split('T')[0] : '';
        if (d !== logDate) return false;
      }
      if (selectedInstructor) {
        const sameRef = String(c.instructorRef?._id || c.instructorRef || '') === String(selectedInstructor._id);
        const sameName = (c.instructor || '').toLowerCase() === String(selectedInstructor.name || '').toLowerCase();
        if (!sameRef && !sameName) return false;
      } else if (!isStaff && onlyMine && user?.name) {
        const sameRef = user.instructorRef && String(c.instructorRef?._id || c.instructorRef) === String(user.instructorRef);
        const sameName = (c.instructor || '').toLowerCase() === user.name.toLowerCase();
        if (!sameRef && !sameName) return false;
      }
      return true;
    });
  }, [classes, logDate, onlyMine, user, isStaff, selectedInstructor]);

  const instructorClassHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return classes
      .filter((c) => {
        if (c.status && c.status !== 'Completed') return false;
        if (selectedInstructor) {
          const sameRef = String(c.instructorRef?._id || c.instructorRef || '') === String(selectedInstructor._id);
          const sameName = (c.instructor || '').toLowerCase() === String(selectedInstructor.name || '').toLowerCase();
          if (!sameRef && !sameName) return false;
        } else if (!isStaff && user?.name) {
          const sameRef = user.instructorRef && String(c.instructorRef?._id || c.instructorRef) === String(user.instructorRef);
          const sameName = (c.instructor || '').toLowerCase() === user.name.toLowerCase();
          if (!sameRef && !sameName) return false;
        }
        if (q) {
          const hay = `${c.student?.fullName || ''} ${c.student?.studentId || ''} ${c.trainingType || ''} ${c.vehicleNo || ''} ${c.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.classDate || b.createdAt || 0) - new Date(a.classDate || a.createdAt || 0));
  }, [classes, selectedInstructor, isStaff, user, historySearch]);

  const studentClasses = useMemo(() => {
    if (!selectedStudent) return [];
    return classes.filter((c) => String(c.student?._id || c.student) === String(selectedStudent._id));
  }, [classes, selectedStudent]);

  const reportStats = useMemo(() => {
    const mine = classes.filter((c) => {
      if (selectedInstructor) {
        const sameRef = String(c.instructorRef?._id || c.instructorRef || '') === String(selectedInstructor._id);
        const sameName = (c.instructor || '').toLowerCase() === String(selectedInstructor.name || '').toLowerCase();
        return sameRef || sameName;
      }
      if (isStaff) return true;
      if (!user?.name) return true;
      const sameRef = user.instructorRef && String(c.instructorRef?._id || c.instructorRef) === String(user.instructorRef);
      const sameName = (c.instructor || '').toLowerCase() === user.name.toLowerCase();
      return sameRef || sameName;
    });
    const totalKm = mine.reduce((sum, c) => sum + (Number(c.km) || 0), 0);
    const totalH = mine.reduce((sum, c) => sum + (Number(c.hPracticeCount) || 0), 0);
    const totalEq = Math.round(((totalKm / 5) + (totalH / 3)) * 10) / 10;
    const completedStudents = scopedStudents.filter((s) => s.trainingProgress?.status === 'Completed').length;
    const testReadyStudents = scopedStudents.filter((s) => s.trainingProgress?.status === 'Test Ready').length;
    return {
      sessions: mine.length,
      totalKm,
      totalH,
      totalEq,
      completedStudents,
      testReadyStudents
    };
  }, [classes, scopedStudents, user, isStaff, selectedInstructor]);

  const handleQuickClass = async (student, mode) => {
    try {
      const payload =
        mode === 'road'
          ? {
              student: student._id,
              trainingType: 'Road Driving',
              km: 5,
              hPracticeCount: 0,
              hours: 1,
              classDate: todayISO(),
              instructorRef: selectedInstructor?._id || user?.instructorRef || undefined,
              instructor: selectedInstructor?.name || user?.name || 'Instructor',
              notes: 'Quick +Road (5 km) from Instructor OS'
            }
          : {
              student: student._id,
              trainingType: 'H Track Practice',
              km: 0,
              hPracticeCount: 1,
              hours: 1,
              classDate: todayISO(),
              instructorRef: selectedInstructor?._id || user?.instructorRef || undefined,
              instructor: selectedInstructor?.name || user?.name || 'Instructor',
              notes: 'Quick +H (1 H) from Instructor OS'
            };
      await createClass(payload);
      notify(mode === 'road' ? `Logged +5 km Road for ${student.fullName}` : `Logged +1 H for ${student.fullName}`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to log class');
    }
  };

  const handleCreateProfile = async (e) => {
    e.preventDefault();
    try {
      await createStudent({
        fullName: profileForm.fullName,
        primaryMobile: profileForm.primaryMobile,
        vehicleType: profileForm.vehicleType,
        notes: profileForm.notes,
        status: 'Active',
        trainingProgress: { requiredClasses: 25 }
      });
      setAddProfileOpen(false);
      setProfileForm({ fullName: '', primaryMobile: '', vehicleType: '4 Wheeler', notes: '' });
      notify('Provisional student profile added');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to add student profile');
    }
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    if (classForm.status !== 'Scheduled' && classForm.classDate > todayISO()) {
      setError('Future dates are only allowed for Scheduled classes');
      return;
    }
    try {
      if (classForm.status === 'Scheduled') {
        await createSchedule({
          date: classForm.classDate,
          timeSlot: classForm.timeSlot || '07:00 AM - 08:30 AM',
          classType: classForm.trainingType,
          instructor: selectedInstructor?.name || user?.name || 'Instructor',
          instructorRef: selectedInstructor?._id || user?.instructorRef || null,
          vehicleNo: classForm.vehicleNo || '',
          students: [classForm.student],
          remarks: classForm.notes || '',
          status: 'Scheduled'
        });
        notify('Class scheduled to Class Plan');
      } else {
        await createClass({
          ...classForm,
          km: Number(classForm.km) || 0,
          hPracticeCount: Number(classForm.hPracticeCount) || 0,
          hours: Number(classForm.hours) || 1,
          instructorRef: selectedInstructor?._id || user?.instructorRef || undefined,
          instructor: selectedInstructor?.name || user?.name || 'Instructor'
        });
        notify('Class session logged');
      }
      setAddClassOpen(false);
      setClassForm({
        student: '',
        classDate: todayISO(),
        timeSlot: '07:00 AM - 08:30 AM',
        status: 'Completed',
        trainingType: 'Road Driving',
        km: 5,
        hPracticeCount: 0,
        hours: 1,
        vehicleNo: '',
        notes: ''
      });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to create class');
    }
  };

  const handleLogFuel = async (e) => {
    e.preventDefault();
    try {
      await createExpense({
        title: `Fuel Log (${fuelForm.vehicleNo || 'Training Vehicle'})`,
        category: 'Fuel',
        amount: Number(fuelForm.amount),
        date: fuelForm.date,
        notes: fuelForm.notes || `Logged by Instructor ${user?.name || ''}`
      });
      setFuelOpen(false);
      setFuelForm({ amount: '', vehicleNo: '', date: todayISO(), notes: '' });
      notify('Fuel expense logged');
    } catch (err) {
      setError(err.message || 'Failed to log fuel expense');
    }
  };

  const handleOverrideTarget = async () => {
    if (!selectedStudent) return;
    const reqCls = Math.max(1, Number(overrideTarget) || 25);
    try {
      await updateStudent(selectedStudent._id, {
        trainingProgress: {
          ...(selectedStudent.trainingProgress || {}),
          requiredClasses: reqCls
        }
      });
      notify(`Updated target to ${reqCls} classes`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to update target');
    }
  };

  const handleVoidConfirm = async (e) => {
    e.preventDefault();
    if (!voidTarget || !voidReason.trim()) return;
    try {
      await voidClass(voidTarget._id, voidReason.trim());
      setVoidTarget(null);
      setVoidReason('');
      notify('Class entry voided and progress recalculated');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to void class');
    }
  };

  const handleStartSchedule = async (sch) => {
    try {
      await startScheduleSession(sch._id);
      notify('Class started (Live)');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to start class');
    }
  };

  const handleCompleteSchedule = async (sch) => {
    try {
      await completeSchedule(sch._id, {
        instructorRef: user?.instructorRef || undefined,
        instructor: user?.name || 'Instructor'
      });
      notify('Scheduled class marked complete');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to complete schedule');
    }
  };

  const handleCancelSchedule = async (sch) => {
    const reason = window.prompt('Reason for cancelling this scheduled class?', 'Cancelled by instructor');
    if (reason === null) return;
    try {
      await updateSchedule(sch._id, { status: 'Cancelled', cancelReason: reason });
      notify('Scheduled class cancelled');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to cancel schedule');
    }
  };

  return (
    <MainLayout>
      <Navbar title={isStaff ? 'Instructor View' : 'Instructor Class OS'} />

      <div className="p-6 space-y-5">
        {toast && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{toast}</span>
          </div>
        )}
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError('')} className="underline text-[11px]">Dismiss</button>
          </div>
        )}

        {/* Staff Instructor Switcher */}
        {isStaff && (
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mr-1">
                Viewing Instructor:
              </span>
              <button
                onClick={() => setSelectedInstructorId('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  selectedInstructorId === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                }`}
              >
                All Instructors ({instructors.length})
              </button>
              {instructors.map((ins) => (
                <button
                  key={ins._id}
                  onClick={() => setSelectedInstructorId(String(ins._id))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    String(selectedInstructorId) === String(ins._id)
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {ins.name}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Students: <b>{scopedStudents.length}</b></span>
              <span>Schedules: <b>{activeClassPlans.length}</b></span>
              <span>Sessions: <b>{reportStats.sessions}</b></span>
              <span>Road: <b>{reportStats.totalKm} km</b></span>
              <span>H: <b>{reportStats.totalH}</b></span>
            </div>
          </div>
        )}

        {/* Top Tabs & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {[
              { id: 'students', label: `Students (${scopedStudents.length})`, icon: Users },
              { id: 'daily-log', label: `Daily Log (${filteredLogs.length})`, icon: CalendarCheck },
              { id: 'class-plan', label: `Class Plan (${activeClassPlans.length})`, icon: ClipboardList },
              { id: 'class-history', label: `Class History (${instructorClassHistory.length})`, icon: History },
              { id: 'reports', label: 'Reports', icon: BarChart3 }
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition ${
                    activeTab === tab.id
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAddProfileOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-bold hover:bg-slate-50"
            >
              <Plus size={14} />
              <span>Add Profile</span>
            </button>
            <button
              onClick={() => setFuelOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold"
            >
              <Fuel size={14} />
              <span>+ Fuel</span>
            </button>
            <button
              onClick={() => setAddClassOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold"
            >
              <Plus size={14} />
              <span>+ Add Class</span>
            </button>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : (
          <>
            {/* TAB 1: STUDENTS */}
            {activeTab === 'students' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-3 items-center">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search student name, mobile, or ID..."
                      className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                    />
                  </div>
                  <select
                    value={progressFilter}
                    onChange={(e) => setProgressFilter(e.target.value)}
                    className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold"
                  >
                    <option value="all">All Progress States</option>
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Test Ready">Test Ready</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredStudents.length === 0 ? (
                    <div className="col-span-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center text-xs text-slate-500">
                      No students found in your assigned batches.
                    </div>
                  ) : (
                    filteredStudents.map((stu) => {
                    const tp = stu.trainingProgress || {};
                    const eq = tp.equivalentClasses || 0;
                    const req = tp.requiredClasses || 25;
                    const pct = Math.min(100, Math.round((eq / req) * 100));
                    return (
                      <div
                        key={stu._id}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                {stu.fullName}
                              </h3>
                              <p className="text-[11px] text-slate-500 font-mono">
                                {stu.studentId} • {stu.primaryMobile || 'No Mobile'}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {selectedInstructor &&
                                String(stu.assignedInstructor?._id || stu.assignedInstructor || '') !== String(selectedInstructor._id) &&
                                !(instructorBatchIds && instructorBatchIds.has(String(stu.batch?._id || stu.batch || ''))) && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    Quick Class
                                  </span>
                                )}
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                {tp.status || 'Not Started'}
                              </span>
                            </div>
                          </div>

                          <div className="mt-3 space-y-1.5">
                            <div className="flex justify-between text-[11px] font-semibold">
                              <span className="text-slate-500">
                                {eq} / {req} eq classes ({tp.totalKm || 0} km • {tp.hTrackClassesCount || 0} H)
                              </span>
                              <span className="text-red-600">{pct}%</span>
                            </div>
                            <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-red-600 rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                          <button
                            onClick={() => handleQuickClass(stu, 'road')}
                            className="flex-1 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-md text-[11px] font-bold"
                          >
                            + Road (5 km)
                          </button>
                          <button
                            onClick={() => handleQuickClass(stu, 'h')}
                            className="flex-1 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-md text-[11px] font-bold"
                          >
                            + H (1 H)
                          </button>
                          <button
                            onClick={() => {
                              setSelectedStudent(stu);
                              setOverrideTarget(String(req));
                            }}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-[11px] font-bold"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    );
                  })
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: DAILY LOG */}
            {activeTab === 'daily-log' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="date"
                    max={todayISO()}
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={onlyMine}
                      onChange={(e) => setOnlyMine(e.target.checked)}
                    />
                    <span>Show only my sessions ({user?.name})</span>
                  </label>
                </div>

                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="p-3">Date</th>
                        <th className="p-3">Student</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">KM / H</th>
                        <th className="p-3">Instructor</th>
                        <th className="p-3">Notes</th>
                        <th className="p-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {filteredLogs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-slate-400">
                            No class logs for the selected filter.
                          </td>
                        </tr>
                      ) : (
                        filteredLogs.map((cls) => (
                          <tr key={cls._id}>
                            <td className="p-3 font-mono">
                              {cls.classDate ? new Date(cls.classDate).toLocaleDateString() : '—'}
                            </td>
                            <td className="p-3 font-bold text-slate-800 dark:text-slate-100">
                              {cls.student?.fullName || 'Student'}
                            </td>
                            <td className="p-3">{cls.trainingType}</td>
                            <td className="p-3 font-mono">
                              {cls.km || 0} km / {cls.hPracticeCount || 0} H
                            </td>
                            <td className="p-3">{cls.instructor}</td>
                            <td className="p-3 text-slate-500">{cls.notes || '—'}</td>
                            <td className="p-3 text-right">
                              <button
                                onClick={() => setVoidTarget(cls)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-red-600 hover:bg-red-50 rounded"
                              >
                                <Ban size={12} />
                                <span>Void</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: CLASS PLAN */}
            {activeTab === 'class-plan' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeClassPlans.length === 0 ? (
                  <div className="col-span-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center text-xs text-slate-400">
                    No pending scheduled classes. Completed classes appear in Class History.
                  </div>
                ) : (
                  activeClassPlans.map((sch) => {
                    const stuNames = Array.isArray(sch.students) && sch.students.length > 0
                      ? sch.students.map((s) => s.fullName).filter(Boolean).join(', ')
                      : 'Batch Session';
                    const canComplete = ['Approved', 'Planned', 'Scheduled', 'Rescheduled'].includes(sch.status);
                    return (
                      <div
                        key={sch._id}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                              {stuNames}
                            </p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                sch.status === 'Approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                  : sch.status === 'Requested'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                    : sch.status === 'Completed'
                                      ? 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {sch.status || 'Planned'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {sch.date ? new Date(sch.date).toLocaleDateString('en-IN') : '—'} • {sch.timeSlot || 'Slot TBD'} • {sch.classType || 'Road & H'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {canComplete && sch.status !== 'Live' && (
                            <button
                              onClick={() => handleStartSchedule(sch)}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-bold shrink-0"
                            >
                              Start
                            </button>
                          )}
                          {sch.status === 'Live' && sch.startedAt && (
                            <span className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              Live since {new Date(sch.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          {canComplete && canAction('classes.complete') && (
                            <button
                              onClick={() => handleCompleteSchedule(sch)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold shrink-0"
                            >
                              Mark Complete
                            </button>
                          )}
                          {canComplete && canAction('classes.cancel') && (
                            <button
                              onClick={() => handleCancelSchedule(sch)}
                              className="px-2.5 py-1.5 border border-red-200 text-red-600 hover:bg-red-50 rounded-md text-xs font-bold shrink-0"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 4: CLASS HISTORY */}
            {activeTab === 'class-history' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search student, type, vehicle, notes..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div className="text-xs font-semibold text-slate-500">
                    Total Classes: <span className="text-slate-900 dark:text-white font-bold">{instructorClassHistory.length}</span>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="p-3">Date</th>
                        <th className="p-3">Time</th>
                        <th className="p-3">Student</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">KM / H</th>
                        <th className="p-3">Vehicle</th>
                        <th className="p-3">Instructor</th>
                        <th className="p-3">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {instructorClassHistory.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-6 text-center text-slate-400">
                            No class history found for this instructor.
                          </td>
                        </tr>
                      ) : (
                        instructorClassHistory.map((cls) => (
                          <tr key={cls._id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                            <td className="p-3 font-mono whitespace-nowrap">
                              {cls.classDate ? new Date(cls.classDate).toLocaleDateString('en-IN') : '—'}
                            </td>
                            <td className="p-3 font-mono whitespace-nowrap text-slate-500">
                              <span className="block">{cls.timeSlot || '—'}</span>
                            </td>
                            <td className="p-3 font-bold text-slate-800 dark:text-slate-100">
                              {cls.student?.fullName || 'Student'}
                              {cls.student?.studentId && (
                                <span className="block text-[10px] font-mono font-normal text-slate-400">
                                  {cls.student.studentId}
                                </span>
                              )}
                            </td>
                            <td className="p-3">{cls.trainingType || '—'}</td>
                            <td className="p-3 font-mono whitespace-nowrap">
                              {cls.km || 0} km / {cls.hPracticeCount || cls.hCount || 0} H
                            </td>
                            <td className="p-3 font-mono text-slate-600 dark:text-slate-300">
                              {cls.vehicleNo || cls.vehicleRef?.vehicleNumber || '—'}
                            </td>
                            <td className="p-3">{cls.instructor || '—'}</td>
                            <td className="p-3 text-slate-500 max-w-xs truncate" title={cls.notes || ''}>
                              {cls.notes || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 5: REPORTS (Training Operational Summary Only) */}
            {activeTab === 'reports' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { label: 'My Logged Sessions', val: reportStats.sessions },
                  { label: 'Total Road Distance', val: `${reportStats.totalKm} km` },
                  { label: 'Total H Practices', val: `${reportStats.totalH} H` },
                  { label: 'Equivalent Classes Delivered', val: reportStats.totalEq },
                  { label: 'Test Ready Students', val: reportStats.testReadyStudents },
                  { label: 'Completed Students', val: reportStats.completedStudents }
                ].map((item) => (
                  <div
                    key={item.label}
                    className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5"
                  >
                    <p className="text-xs text-slate-500 font-medium">{item.label}</p>
                    <p className="text-2xl font-black text-slate-900 dark:text-slate-100 mt-1">
                      {item.val}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Student Details Modal */}
      <Modal
        isOpen={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent ? `${selectedStudent.fullName} — Training & Collection` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedStudent && (
          <div className="space-y-5 text-xs">
            {/* Target Override */}
            <div className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
                <SlidersHorizontal size={14} className="text-red-600" />
                <span>Target Classes (Default 25):</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={overrideTarget}
                  onChange={(e) => setOverrideTarget(e.target.value)}
                  className="w-20 px-2.5 py-1.5 border border-slate-300 dark:border-slate-600 dark:bg-slate-800 rounded text-xs font-bold"
                />
                <button
                  onClick={handleOverrideTarget}
                  className="px-3 py-1.5 bg-slate-900 text-white rounded text-xs font-bold"
                >
                  Update Target
                </button>
              </div>
            </div>

            {/* Class History */}
            <div>
              <h4 className="font-bold text-slate-800 dark:text-slate-100 mb-2">
                Class History ({studentClasses.length})
              </h4>
              <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-700">
                {studentClasses.length === 0 ? (
                  <p className="p-4 text-center text-slate-400">No classes logged yet.</p>
                ) : (
                  studentClasses.map((c) => (
                    <div key={c._id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          {c.trainingType} — {c.km || 0} km / {c.hPracticeCount || 0} H
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {c.classDate ? new Date(c.classDate).toLocaleDateString() : '—'} • {c.instructor}
                        </p>
                      </div>
                      <button
                        onClick={() => setVoidTarget(c)}
                        className="px-2 py-1 text-[11px] font-bold text-red-600 hover:bg-red-50 rounded"
                      >
                        Void
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Provisional Student Modal */}
      <Modal
        isOpen={addProfileOpen}
        onClose={() => setAddProfileOpen(false)}
        title="Add Provisional Student Profile"
      >
        <form onSubmit={handleCreateProfile} className="space-y-3 text-xs">
          <input
            type="text"
            required
            value={profileForm.fullName}
            onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
            placeholder="Student Full Name"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <input
            type="text"
            required
            value={profileForm.primaryMobile}
            onChange={(e) => setProfileForm({ ...profileForm, primaryMobile: e.target.value })}
            placeholder="10-digit Mobile Number"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <select
            value={profileForm.vehicleType}
            onChange={(e) => setProfileForm({ ...profileForm, vehicleType: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          >
            <option value="4 Wheeler">4 Wheeler</option>
            <option value="2 Wheeler">2 Wheeler</option>
            <option value="Both">Both</option>
          </select>
          <textarea
            rows={2}
            value={profileForm.notes}
            onChange={(e) => setProfileForm({ ...profileForm, notes: e.target.value })}
            placeholder="Notes"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <button type="submit" className="w-full py-2 bg-red-600 text-white font-bold rounded-md">
            Create Profile
          </button>
        </form>
      </Modal>

      {/* Add Class Modal */}
      <Modal isOpen={addClassOpen} onClose={() => setAddClassOpen(false)} title="Log Training Class">
        <form onSubmit={handleCreateClass} className="space-y-3 text-xs">
          <select
            required
            value={classForm.student}
            onChange={(e) => setClassForm({ ...classForm, student: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          >
            <option value="">Select Student</option>
            {students.map((s) => (
              <option key={s._id} value={s._id}>
                {s.fullName} ({s.primaryMobile || s.studentId})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={classForm.status || 'Completed'}
              onChange={(e) => setClassForm({ ...classForm, status: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-md font-semibold"
            >
              <option value="Completed">Completed (Log to History)</option>
              <option value="Scheduled">Scheduled (Add to Class Plan)</option>
            </select>
            <input
              type="text"
              value={classForm.timeSlot || ''}
              onChange={(e) => setClassForm({ ...classForm, timeSlot: e.target.value })}
              placeholder="07:00 AM - 08:30 AM"
              className="px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              max={classForm.status === 'Scheduled' ? undefined : todayISO()}
              required
              value={classForm.classDate}
              onChange={(e) => setClassForm({ ...classForm, classDate: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-md"
            />
            <select
              value={classForm.trainingType}
              onChange={(e) => setClassForm({ ...classForm, trainingType: e.target.value })}
              className="px-3 py-2 border border-slate-300 rounded-md"
            >
              <option value="Road Driving">Road Driving</option>
              <option value="H Track Practice">H Track Practice</option>
              <option value="Both Road & H">Both Road & H</option>
              <option value="2 Wheeler">2 Wheeler</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Road KM</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={classForm.km}
                onChange={(e) => setClassForm({ ...classForm, km: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">H Count</label>
              <input
                type="number"
                min="0"
                value={classForm.hPracticeCount}
                onChange={(e) => setClassForm({ ...classForm, hPracticeCount: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Hours</label>
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={classForm.hours}
                onChange={(e) => setClassForm({ ...classForm, hours: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <select
            value={classForm.vehicleNo}
            onChange={(e) => setClassForm({ ...classForm, vehicleNo: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          >
            <option value="">Default Vehicle</option>
            {vehicles.map((v) => (
              <option key={v._id} value={v.vehicleNumber}>
                {v.vehicleNumber} ({v.brand} {v.model})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={classForm.notes}
            onChange={(e) => setClassForm({ ...classForm, notes: e.target.value })}
            placeholder="Session notes"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <button type="submit" className="w-full py-2 bg-red-600 text-white font-bold rounded-md">
            Save Class Session
          </button>
        </form>
      </Modal>

      {/* Fuel Expense Modal */}
      <Modal isOpen={fuelOpen} onClose={() => setFuelOpen(false)} title="Log Fuel Expense">
        <form onSubmit={handleLogFuel} className="space-y-3 text-xs">
          <input
            type="number"
            required
            min="1"
            value={fuelForm.amount}
            onChange={(e) => setFuelForm({ ...fuelForm, amount: e.target.value })}
            placeholder="Fuel Amount (₹)"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <input
            type="text"
            value={fuelForm.vehicleNo}
            onChange={(e) => setFuelForm({ ...fuelForm, vehicleNo: e.target.value })}
            placeholder="Vehicle Reg No (e.g. KL-10-XX-1234)"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <input
            type="date"
            max={todayISO()}
            value={fuelForm.date}
            onChange={(e) => setFuelForm({ ...fuelForm, date: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <input
            type="text"
            value={fuelForm.notes}
            onChange={(e) => setFuelForm({ ...fuelForm, notes: e.target.value })}
            placeholder="Pump / remarks"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <button type="submit" className="w-full py-2 bg-amber-600 text-white font-bold rounded-md">
            Submit Fuel Log
          </button>
        </form>
      </Modal>

      {/* Void Class Modal */}
      <Modal isOpen={Boolean(voidTarget)} onClose={() => setVoidTarget(null)} title="Void Class Entry">
        <form onSubmit={handleVoidConfirm} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Voiding marks this entry as Voided (preserving audit trail) and recalculates student progress.
          </p>
          <input
            type="text"
            required
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            placeholder="Reason for voiding (required)"
            className="w-full px-3 py-2 border border-slate-300 rounded-md"
          />
          <button type="submit" className="w-full py-2 bg-red-600 text-white font-bold rounded-md">
            Confirm Void
          </button>
        </form>
      </Modal>

      {/* Assigned Class Pop-up Alert for Instructor */}
      <Modal
        isOpen={assignedAlertOpen && unseenAssignedSchedules.length > 0}
        onClose={() => dismissAssignedAlert(false)}
        title={`Assigned Classes (${unseenAssignedSchedules.length})`}
      >
        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
            <Bell size={15} className="shrink-0" />
            <span>You have {unseenAssignedSchedules.length} assigned class session(s).</span>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {unseenAssignedSchedules.map((sch) => {
              const stuNames =
                Array.isArray(sch.students) && sch.students.length > 0
                  ? sch.students.map((s) => s.fullName).filter(Boolean).join(', ')
                  : 'Batch Session';
              return (
                <div
                  key={sch._id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{stuNames}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {sch.date ? new Date(sch.date).toLocaleDateString('en-IN') : '—'} • {sch.timeSlot || 'Slot TBD'} • {sch.classType || 'Road & H'}
                    </div>
                    {sch.vehicleNo && (
                      <div className="text-[11px] text-slate-500 font-mono">Vehicle: {sch.vehicleNo}</div>
                    )}
                    {sch.remarks && (
                      <div className="text-[11px] text-slate-400 truncate">{sch.remarks}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {sch.status !== 'Live' && (
                      <button
                        type="button"
                        onClick={() => handleStartSchedule(sch)}
                        className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-bold shrink-0"
                      >
                        Start
                      </button>
                    )}
                    {canAction('classes.complete') && (
                      <button
                        type="button"
                        onClick={() => handleCompleteSchedule(sch)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold shrink-0"
                      >
                        Mark Complete
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => dismissAssignedAlert(true)}
              className="px-3 py-1.5 rounded-md border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
            >
              View Class Plan
            </button>
            <button
              type="button"
              onClick={() => dismissAssignedAlert(false)}
              className="px-3 py-1.5 rounded-md bg-slate-900 text-white font-semibold hover:bg-slate-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      </Modal>
    </MainLayout>
  );
};

export default InstructorOSPage;
