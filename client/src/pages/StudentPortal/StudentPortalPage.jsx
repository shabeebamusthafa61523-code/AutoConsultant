import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MainLayout from '../../layouts/MainLayout';
import Navbar from '../../components/Navbar';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';
import ReceiptModal from '../../components/ReceiptModal';
import {
  getMyPortalData,
  requestClassSlot,
  updateMyClassRequest,
  submitStudentDocument,
  submitSupportTicket,
  getStudentNotifications,
  markStudentNotificationRead
} from '../../services/studentPortalService';
import {
  Home,
  BookOpen,
  CalendarCheck,
  Wallet,
  UserCheck,
  Award,
  CheckCircle2,
  Phone,
  MessageCircle,
  ExternalLink,
  RefreshCw,
  Printer,
  Receipt
} from 'lucide-react';

const WORKFLOW_11 = [
  'New Application',
  'Waiting for LL Slot',
  'LL Slot Booked',
  'LL Passed / Failed',
  'Final Test Waiting',
  'Final Test Booked',
  'Passed',
  'Failed & Retest',
  'Fee Management',
  'Completed',
  'Post Licence Training'
];

const JOURNEY_8 = [
  ['Application', 'അപേക്ഷ ആരംഭിച്ചു'],
  ['Documents', 'രേഖകളുടെ പരിശോധന'],
  ['Admission', 'അഡ്മിഷനും ഫീസും'],
  ['LL', 'ലേണേഴ്സ് ലൈസൻസ്'],
  ['Training', 'പ്രായോഗിക പരിശീലനം'],
  ['Final Test', 'ഡ്രൈവിംഗ് ടെസ്റ്റ്'],
  ['Licence', 'ലൈസൻസ് അംഗീകാരം'],
  ['Completed', 'സേവനം പൂർത്തിയായി']
];

const LESSONS = [
  {
    title: 'Road Signs',
    sub: 'റോഡ് അടയാളങ്ങൾ',
    body: 'Stop, Give Way, No Entry, Speed Limit, Pedestrian Crossing എന്നിവ ആദ്യം പരിശീലിക്കുക. ഔദ്യോഗിക പഠനത്തിന് MVD LEADS ഉപയോഗിക്കുക.'
  },
  {
    title: 'Road Rules',
    sub: 'റോഡ് സുരക്ഷ',
    body: 'കണ്ണാടികൾ പരിശോധിക്കുക; സുരക്ഷിത അകലം പാലിക്കുക; turn ചെയ്യുന്നതിന് മുമ്പ് signal നൽകുക.'
  },
  {
    title: 'Vehicle Controls',
    sub: 'വാഹന നിയന്ത്രണം',
    body: 'Seat, mirrors, seat belt, steering, brake, clutch, gears എന്നിവ instructor-ന്റെ മേൽനോട്ടത്തിൽ പഠിക്കുക.'
  },
  {
    title: 'Safe Driving',
    sub: 'സുരക്ഷിത ഡ്രൈവിംഗ്',
    body: 'ശ്രദ്ധചിതറിക്കുന്ന മൊബൈൽ ഉപയോഗങ്ങൾ ഒഴിവാക്കുക. യാത്രയ്ക്ക് മുമ്പ് സുരക്ഷാ പരിശോധന നടത്തുക.'
  }
];

const QUIZ = [
  {
    q: 'STOP അടയാളം കണ്ടാൽ എന്തുചെയ്യണം?',
    o: ['വേഗം കൂട്ടുക', 'പൂർണമായി നിർത്തി സുരക്ഷ ഉറപ്പാക്കുക', 'ഹോൺ മാത്രം അടിക്കുക'],
    a: 1
  },
  {
    q: 'വാഹനം തിരിക്കുന്നതിന് മുമ്പ് എന്താണ് ചെയ്യേണ്ടത്?',
    o: ['Signal നൽകുകയും കണ്ണാടി പരിശോധിക്കുകയും ചെയ്യുക', 'പെട്ടെന്ന് തിരിക്കുക', 'പാതയുടെ മധ്യത്തിൽ നിർത്തുക'],
    a: 0
  },
  {
    q: 'ഡ്രൈവ് ചെയ്യുമ്പോൾ ഫോൺ ഉപയോഗിക്കുന്നത്?',
    o: ['വേഗം കുറച്ചാൽ മതി', 'സുരക്ഷിത സ്ഥലത്ത് നിർത്തിയ ശേഷം മാത്രം', 'എപ്പോഴും സുരക്ഷിതമാണ്'],
    a: 1
  },
  {
    q: 'Pedestrian crossing സമീപിക്കുമ്പോൾ?',
    o: ['കാൽനടയാത്രക്കാർക്ക് കടക്കാൻ അവസരം നൽകുക', 'വേഗം കൂട്ടുക', 'ശ്രദ്ധിക്കേണ്ടതില്ല'],
    a: 0
  }
];

const TIMES = [
  '07:00 AM - 07:30 AM',
  '07:30 AM - 08:00 AM',
  '08:00 AM - 08:30 AM',
  '04:00 PM - 04:30 PM',
  '04:30 PM - 05:00 PM'
];

const todayISO = () => new Date().toISOString().split('T')[0];

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not scheduled';

const StudentPortalPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || 'home';
  const setTab = (nextTab) => setSearchParams({ tab: nextTab });
  const [classSubTab, setClassSubTab] = useState('scheduled');
  const [loading, setLoading] = useState(true);
  const [portal, setPortal] = useState(null);
  const [toast, setToast] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [bookingDate, setBookingDate] = useState(todayISO());
  const [bookingSlot, setBookingSlot] = useState(TIMES[0]);
  const [bookingNotes, setBookingNotes] = useState('');

  const [docForm, setDocForm] = useState({ documentType: 'Aadhaar / ID', documentNumber: '', fileName: '', remarks: '' });
  const [supportForm, setSupportForm] = useState({ category: 'Training', description: '' });

  const [quizOpen, setQuizOpen] = useState(false);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizAns, setQuizAns] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [recentNotifs, setRecentNotifs] = useState([]);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadPortal = async () => {
    try {
      setLoading(true);
      setErrMsg('');
      const [data, notifRes] = await Promise.all([
        getMyPortalData(),
        getStudentNotifications({ limit: 5 }).catch(() => ({ notifications: [] }))
      ]);
      setPortal(data);
      setRecentNotifs(notifRes?.notifications || []);
    } catch (err) {
      setErrMsg(err.message || 'Failed to load Student Corner 360');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortal();
    const onFocus = () => loadPortal();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const stageIndex = useMemo(() => {
    const status = portal?.student?.currentStatus || '';
    if (status === 'Completed') return 10;
    if (status === 'Test Passed' || status === 'Passed') return 7;
    if (status === 'Retest') return 8;
    if (status === 'Test Scheduled') return 6;
    if (status === 'Training') return 5;
    if (status === 'LL Approved') return 4;
    if (status === 'LL Processing') return 2;
    const code = Number(portal?.application?.workflowStageCode || 0);
    if (code >= 1 && code <= 11) return code;
    return 1;
  }, [portal]);

  const journeyIndex = useMemo(() => {
    if (stageIndex >= 10) return 7;
    if (stageIndex === 7) return 6;
    if (stageIndex >= 5) return 5;
    if (stageIndex >= 3) return 3;
    if (stageIndex === 2) return 1;
    return 0;
  }, [stageIndex]);

  const handleBookSlot = async (e) => {
    e.preventDefault();
    try {
      setErrMsg('');
      await requestClassSlot({ date: bookingDate, timeSlot: bookingSlot, notes: bookingNotes });
      setBookingNotes('');
      notify('Class request submitted for office confirmation');
      await loadPortal();
    } catch (err) {
      setErrMsg(err.message || 'Could not submit class request');
    }
  };

  const handleCancelBooking = async (id) => {
    try {
      await updateMyClassRequest(id, { action: 'cancel' });
      notify('Class request cancelled');
      await loadPortal();
    } catch (err) {
      setErrMsg(err.message || 'Failed to cancel request');
    }
  };

  const handleDocSubmit = async (e) => {
    e.preventDefault();
    try {
      setErrMsg('');
      await submitStudentDocument(docForm);
      setDocForm({ documentType: 'Aadhaar / ID', documentNumber: '', fileName: '', remarks: '' });
      notify('Document submitted for office verification');
      await loadPortal();
    } catch (err) {
      setErrMsg(err.message || 'Failed to submit document');
    }
  };

  const handleSupportSubmit = async (e) => {
    e.preventDefault();
    try {
      setErrMsg('');
      await submitSupportTicket(supportForm);
      setSupportForm({ category: 'Training', description: '' });
      notify('Support request submitted to BENZ office');
      await loadPortal();
    } catch (err) {
      setErrMsg(err.message || 'Failed to submit support ticket');
    }
  };

  const stu = portal?.student || {};
  const app = portal?.application || {};
  const finalTestDateValue = app?.drivingTest?.drivingTestDate || stu.finalTestDate || stu.testDate || null;
  const finalTestStatusValue = stu.testStatus || app?.drivingTest?.testResult || 'Pending';
  const isUpcomingClass = (c) => {
    if (['Planned', 'Scheduled'].includes(c.status)) return true;
    if (!c.classDate) return false;
    const now = new Date();
    const clsDay = new Date(c.classDate);
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const clsStart = new Date(clsDay.getFullYear(), clsDay.getMonth(), clsDay.getDate());
    if (clsStart > todayStart) return true;
    if (clsStart < todayStart) return false;

    // Same day (today): check timeSlot end time (fallback to start time)
    const parts = String(c.timeSlot || '').split(/\s*-\s*/);
    const targetTime = (parts[1] || parts[0] || '').trim();
    const m = targetTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return false;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const mer = (m[3] || '').toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    const slotEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min, 0, 0);
    return slotEnd > now;
  };
  const scheduledClasses = useMemo(() => {
    const fromSchedules = (portal?.schedules || [])
      .filter((s) => ['Requested', 'Approved', 'Planned', 'Scheduled', 'Rescheduled'].includes(s.status))
      .map((s) => ({
        _id: s._id,
        source: 'schedule',
        date: s.date,
        timeSlot: s.timeSlot,
        type: s.classType || 'Road & H',
        instructor: s.instructor || 'Assigned Instructor',
        vehicleNo: s.vehicleNo || '',
        status: s.status,
        remarks: s.remarks || ''
      }));
    const fromClasses = (portal?.classes || [])
      .filter(isUpcomingClass)
      .map((c) => ({
        _id: c._id,
        source: 'class',
        date: c.classDate,
        timeSlot: c.timeSlot || '—',
        type: c.trainingType || 'Practical Driving',
        instructor: c.instructor || 'Assigned Instructor',
        vehicleNo: c.vehicleNo || '',
        status: ['Planned', 'Scheduled'].includes(c.status) ? c.status : 'Scheduled',
        remarks: c.notes || ''
      }));
    return [...fromSchedules, ...fromClasses].sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [portal]);
  const completedClasses = useMemo(
    () => (portal?.classes || []).filter((c) => !isUpcomingClass(c)),
    [portal]
  );
  const apps = portal?.applications || [];
  const tp = stu.trainingProgress || {};
  const eq = tp.equivalentClasses || 0;
  const target = tp.requiredClasses || 25;
  const pct = Math.min(100, Math.round((eq / target) * 100));

  const appsTotalNet = apps.reduce((sum, a) => sum + (Number(a.feeStructure?.netPayable) || 0), 0);
  const feeTotal =
    apps.length > 1
      ? Math.max(Number(stu.totalFee || 0), appsTotalNet)
      : Number(stu.totalFee ?? app.feeStructure?.netPayable ?? 0);
  const stuPaid = Number((stu.paidAmount || 0) + (stu.advanceAmount || 0));
  const appsPaid = apps.reduce((sum, a) => sum + (Number(a.feeStructure?.totalReceived) || 0), 0);
  const feePaid = stuPaid > 0 ? stuPaid : appsPaid;
  const feeDue = Math.max(0, feeTotal - feePaid);
  const verifiedDocsCount = (portal?.documents || []).filter((d) => d.verificationStatus === 'Verified').length;

  return (
    <MainLayout>
      <Navbar
        title="Student Corner 360"
        subtitle={`Logged in as ${stu.fullName || 'Student'} (${stu.studentId || ''} • ${stu.primaryMobile || ''}) • 5 km = 1 Road • 3 H = 1 H`}
      />

      <div className="p-6 space-y-5">
        {toast && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{toast}</span>
          </div>
        )}
        {errMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between">
            <span>{errMsg}</span>
            <button onClick={() => setErrMsg('')} className="underline text-[11px]">Dismiss</button>
          </div>
        )}

        {/* Top Tabs & Quick Actions (Matching InstructorOSPage) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {[
              { id: 'home', label: 'My Journey', icon: Home },
              { id: 'learn', label: 'Learn & LL', icon: BookOpen },
              { id: 'classes', label: `Classes (${(portal?.classes || []).length})`, icon: CalendarCheck },
              { id: 'fee', label: 'Fee & Receipts', icon: Wallet },
              { id: 'more', label: 'Profile & Support', icon: UserCheck }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                    tab === item.id
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadPortal}
              className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-bold hover:bg-slate-50"
              title="Refresh latest updates from office"
            >
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
            <a
              href="https://wa.me/917992400071"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold"
            >
              <MessageCircle size={14} />
              <span>WhatsApp Office</span>
            </a>
            <button
              onClick={() => {
                setTab('classes');
                setClassSubTab('book');
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold"
            >
              <CalendarCheck size={14} />
              <span>Book Class</span>
            </button>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : (
          <>
            {/* TAB 1: MY JOURNEY */}
            {tab === 'home' && (
              <div className="space-y-5">
                {/* Summary Stat Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <p className="text-xs text-slate-500 font-medium">Current Stage</p>
                    <p className="text-lg font-black text-red-600 mt-1">{WORKFLOW_11[stageIndex - 1]}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{stu.licenceServiceType || stu.coursePackage || stu.vehicleType || 'LMV'}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <p className="text-xs text-slate-500 font-medium">Training Progress</p>
                    <p className="text-lg font-black text-slate-900 dark:text-slate-100 mt-1">
                      {eq} / {target} eq ({pct}%)
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {tp.totalKm || 0} km • {tp.hTrackClassesCount || 0} H
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <p className="text-xs text-slate-500 font-medium">Fee Balance</p>
                    <p className="text-lg font-black text-amber-600 mt-1">₹{feeDue.toLocaleString('en-IN')}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Paid: ₹{feePaid.toLocaleString('en-IN')} / ₹{feeTotal.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <p className="text-xs text-slate-500 font-medium">Final Test / Next Class</p>
                    <p className="text-lg font-black text-slate-900 dark:text-slate-100 mt-1">
                      {finalTestDateValue ? fmtDate(finalTestDateValue) : portal?.schedules?.[0] ? fmtDate(portal.schedules[0].date) : 'Not Scheduled'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {finalTestDateValue
                        ? `Final Test (${finalTestStatusValue})`
                        : `${verifiedDocsCount} Documents Verified`}
                    </p>
                  </div>
                </div>

                {/* 8-Step Journey Bar */}
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      നമസ്കാരം, {stu.fullName} — My Licence Journey
                    </h3>
                    <span className="text-xs font-bold text-red-600">{pct}% Training Complete</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div className="h-full bg-red-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2">
                    {JOURNEY_8.map(([label, ml], i) => {
                      const done = i < journeyIndex || journeyIndex === 7;
                      const now = i === journeyIndex && journeyIndex < 7;
                      return (
                        <div
                          key={label}
                          className={`p-2 rounded-lg border text-center text-[11px] ${
                            done
                              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold'
                              : now
                              ? 'bg-red-50 dark:bg-red-950/30 border-red-400 text-red-700 dark:text-red-300 font-bold'
                              : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          <div>{done ? '✓' : i + 1}. {label}</div>
                          <div className="text-[10px] opacity-80 truncate">{ml}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 11-Stage Application Management */}
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Application Management • 11 Stages
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {WORKFLOW_11.map((name, idx) => {
                      const isCurrent = idx + 1 === stageIndex;
                      return (
                        <div
                          key={name}
                          className={`p-2.5 rounded-lg border text-xs ${
                            isCurrent
                              ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-bold'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <span className="block text-[10px] opacity-75">STAGE {String(idx + 1).padStart(2, '0')}</span>
                          <span>{name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {recentNotifs.length > 0 && (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Recent Notifications</h3>
                      <span className="text-[11px] text-slate-400">Latest {recentNotifs.length} updates</span>
                    </div>
                    <div className="space-y-2">
                      {recentNotifs.map((n) => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={async () => {
                            if (!n.isRead) {
                              await markStudentNotificationRead(n._id).catch(() => {});
                              setRecentNotifs((prev) => prev.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)));
                            }
                            if (n.link) {
                              const qTab = new URLSearchParams(n.link.split('?')[1] || '').get('tab');
                              if (qTab) setTab(qTab);
                            }
                          }}
                          className={`w-full text-left p-3 rounded-lg border transition flex items-start justify-between gap-2 ${
                            !n.isRead
                              ? 'bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/50'
                              : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-slate-100">{n.title}</p>
                            <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                          </div>
                          {!n.isRead && <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 mt-1" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: LEARN & LL */}
            {tab === 'learn' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2 text-xs">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">My Learner&apos;s Licence (LL)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">LL Status</span>
                      <strong className="text-sm text-emerald-600">
                        {stu.learnerLicence?.status || app?.learnerLicence?.llStatus || 'Pending'}
                      </strong>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">LL Date</span>
                      <strong className="text-sm">
                        {fmtDate(stu.llTestDate || app?.learnerLicence?.llTestDate)}
                      </strong>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">LL Number</span>
                      <strong className="text-sm font-mono">
                        {stu.learnerLicence?.llNumber || app?.learnerLicence?.llNumber || 'Not issued'}
                      </strong>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">Issue / Expiry</span>
                      <strong className="text-sm">
                        {fmtDate(stu.learnerLicence?.issueDate || app?.learnerLicence?.llIssueDate)} • {fmtDate(stu.learnerLicence?.expiryDate || app?.learnerLicence?.llExpiryDate)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2 text-xs">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Final Driving Test &amp; Licence (DL)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">Final Test Date</span>
                      <strong className="text-sm text-red-600">{fmtDate(finalTestDateValue)}</strong>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">Test Status</span>
                      <strong className="text-sm">{finalTestStatusValue}</strong>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">DL Number</span>
                      <strong className="text-sm font-mono">
                        {stu.drivingLicence?.dlNumber || app?.licence?.dlNumber || 'Not issued'}
                      </strong>
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span className="text-slate-400 block">DL Status</span>
                      <strong className="text-sm text-emerald-600">
                        {stu.drivingLicence?.status || app?.licence?.licenceStatus || 'Pending'}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {LESSONS.map((l) => (
                    <div
                      key={l.title}
                      className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm space-y-1.5"
                    >
                      <h4 className="font-bold text-sm text-red-600">{l.title} ({l.sub})</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{l.body}</p>
                    </div>
                  ))}
                </div>

                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">Mini Practice Quiz & Official Links</h4>
                    <p className="text-xs text-slate-500">Malayalam road safety practice questions + Sarathi & MVD LEADS</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="https://sarathi.parivahan.gov.in/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 bg-slate-100 dark:bg-slate-700 rounded-lg text-xs font-bold"
                    >
                      <ExternalLink size={13} /> Sarathi Parivahan
                    </a>
                    <a
                      href="https://play.google.com/store/apps/details?id=co.infotura.leads"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 bg-slate-100 dark:bg-slate-700 rounded-lg text-xs font-bold"
                    >
                      <ExternalLink size={13} /> MVD LEADS App
                    </a>
                    <button
                      onClick={() => {
                        setQuizIdx(0);
                        setQuizScore(0);
                        setQuizAns(null);
                        setQuizOpen(true);
                      }}
                      className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold"
                    >
                      Start Practice Quiz
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: CLASSES */}
            {tab === 'classes' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    ['scheduled', `Scheduled Class (${scheduledClasses.length})`],
                    ['book', 'Book Slot'],
                    ['plan', 'Training Plan'],
                    ['history', `Class History (${completedClasses.length})`],
                    ['batch', 'My Batch']
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      onClick={() => setClassSubTab(k)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold border ${
                        classSubTab === k
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {classSubTab === 'scheduled' && (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">Scheduled Classes</h3>
                      <button
                        type="button"
                        onClick={() => setClassSubTab('book')}
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px]"
                      >
                        + Book Slot
                      </button>
                    </div>
                    {scheduledClasses.length === 0 ? (
                      <p className="text-slate-400 py-4 text-center">No upcoming scheduled classes.</p>
                    ) : (
                      <div className="space-y-2">
                        {scheduledClasses.map((s) => (
                          <div
                            key={`${s.source}-${s._id}`}
                            className="p-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between gap-3"
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {fmtDate(s.date)} • {s.timeSlot}
                                </span>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    s.status === 'Approved'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : s.status === 'Requested'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                        : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                                  }`}
                                >
                                  {s.status}
                                </span>
                              </div>
                              <p className="text-slate-500">
                                {s.type} • Instructor: {s.instructor}{s.vehicleNo ? ` • Vehicle: ${s.vehicleNo}` : ''}
                              </p>
                              {s.remarks && <p className="text-[11px] text-slate-400 italic">{s.remarks}</p>}
                            </div>
                            {s.source === 'schedule' && ['Requested', 'Approved', 'Planned', 'Scheduled'].includes(s.status) && (
                              <button
                                onClick={() => handleCancelBooking(s._id)}
                                className="px-2.5 py-1 text-red-600 border border-red-200 rounded text-[11px] font-bold hover:bg-red-50 shrink-0"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {classSubTab === 'book' && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <form
                      onSubmit={handleBookSlot}
                      className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3 text-xs"
                    >
                      <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">Request Driving Class Slot</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="date"
                          min={todayISO()}
                          value={bookingDate}
                          onChange={(e) => setBookingDate(e.target.value)}
                          className="px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                        />
                        <select
                          value={bookingSlot}
                          onChange={(e) => setBookingSlot(e.target.value)}
                          className="px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                        >
                          {TIMES.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="text"
                        value={bookingNotes}
                        onChange={(e) => setBookingNotes(e.target.value)}
                        placeholder="Optional note for instructor/office"
                        className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                      />
                      <button type="submit" className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold">
                        Request Class Booking
                      </button>
                    </form>

                    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2 text-xs">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">My Class Requests & Schedules</h3>
                      {(portal?.schedules || []).length === 0 ? (
                        <p className="text-slate-400">No bookings yet.</p>
                      ) : (
                        portal.schedules.map((s) => (
                          <div
                            key={s._id}
                            className="p-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-bold">{fmtDate(s.date)} • {s.timeSlot}</p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span className="text-slate-500">{s.instructor}</span>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    s.status === 'Approved'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : s.status === 'Requested'
                                        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                        : s.status === 'Cancelled'
                                          ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                                          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                  }`}
                                >
                                  {s.status}
                                </span>
                              </div>
                            </div>
                            {['Requested', 'Approved', 'Planned', 'Scheduled'].includes(s.status) && (
                              <button
                                onClick={() => handleCancelBooking(s._id)}
                                className="px-2.5 py-1 text-red-600 border border-red-200 rounded text-[11px] font-bold hover:bg-red-50"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {classSubTab === 'plan' && (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3 text-xs">
                    <h3 className="font-bold text-sm">25-Class Training Package</h3>
                    <p className="text-slate-500">Formula: Road KM ÷ 5 + H Count ÷ 3 = {eq} / {target} class equivalents</p>
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-500 block">Road Distance</span>
                        <strong className="text-lg">{tp.totalKm || 0} km</strong>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-500 block">H Practices</span>
                        <strong className="text-lg">{tp.hTrackClassesCount || 0} H</strong>
                      </div>
                    </div>
                  </div>
                )}

                {classSubTab === 'history' && (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px]">
                        <tr>
                          <th className="p-3">Date</th>
                          <th className="p-3">Time Slot</th>
                          <th className="p-3">Type</th>
                          <th className="p-3">KM / H</th>
                          <th className="p-3">Instructor</th>
                          <th className="p-3">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {completedClasses.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-6 text-center text-slate-400">
                              No completed classes recorded yet.
                            </td>
                          </tr>
                        ) : (
                          completedClasses.map((c) => (
                            <tr key={c._id}>
                              <td className="p-3 font-mono">{fmtDate(c.classDate)}</td>
                              <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{c.timeSlot || '—'}</td>
                              <td className="p-3 font-bold">{c.trainingType}</td>
                              <td className="p-3 font-mono">{c.km || 0} km / {c.hPracticeCount || 0} H</td>
                              <td className="p-3">{c.instructor}</td>
                              <td className="p-3 text-slate-500">{c.notes || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {classSubTab === 'batch' && (
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2 text-xs">
                    <h3 className="font-bold text-sm">My Assigned Batch</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block">Batch</span>
                        <strong className="text-sm">{stu.batch?.name || 'Not Assigned'}</strong>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block">Instructor</span>
                        <strong className="text-sm">{stu.batch?.instructor || 'Not Assigned'}</strong>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block">Timing</span>
                        <strong className="text-sm">{stu.batch ? `${stu.batch.startTime} - ${stu.batch.endTime}` : '—'}</strong>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block">Vehicle</span>
                        <strong className="text-sm font-mono">{stu.batch?.vehicleNo || '—'}</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: FEE & RECEIPTS */}
            {tab === 'fee' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <span className="text-xs text-slate-500">Agreed Fee (Std Ref ₹10,000)</span>
                    <p className="text-2xl font-black mt-1">₹{feeTotal.toLocaleString('en-IN')}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <span className="text-xs text-slate-500">Verified Paid</span>
                    <p className="text-2xl font-black text-emerald-600 mt-1">₹{feePaid.toLocaleString('en-IN')}</p>
                  </div>
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
                    <span className="text-xs text-slate-500">Balance Due</span>
                    <p className="text-2xl font-black text-amber-600 mt-1">₹{feeDue.toLocaleString('en-IN')}</p>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm flex items-center gap-1.5">
                      <Receipt size={15} className="text-red-600" />
                      <span>Payments & Receipts ({(portal?.verifiedPayments || []).length})</span>
                    </h3>
                  </div>
                  {(portal?.verifiedPayments || []).length === 0 ? (
                    <p className="text-slate-400 py-4 text-center">No payment receipts recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px]">
                          <tr>
                            <th className="p-3">Receipt No</th>
                            <th className="p-3">Date</th>
                            <th className="p-3">Type</th>
                            <th className="p-3">Method</th>
                            <th className="p-3">Amount</th>
                            <th className="p-3 text-right">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                          {portal.verifiedPayments.map((p) => (
                            <tr key={p._id}>
                              <td className="p-3 font-mono font-bold text-slate-800 dark:text-slate-100">{p.receiptNo || '—'}</td>
                              <td className="p-3">{fmtDate(p.paymentDate)}</td>
                              <td className="p-3">{p.paymentType || 'Fee Payment'}</td>
                              <td className="p-3">{p.paymentMethod || 'Cash'}</td>
                              <td className="p-3 font-bold text-emerald-600">₹{Number(p.amount).toLocaleString('en-IN')}</td>
                              <td className="p-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedReceipt(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-bold"
                                >
                                  <Printer size={12} />
                                  <span>View Receipt</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: PROFILE & SUPPORT */}
            {tab === 'more' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3">
                  <h3 className="font-bold text-sm">My Profile</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div><span className="text-slate-400">Name:</span> <strong>{stu.fullName}</strong></div>
                    <div><span className="text-slate-400">Student ID:</span> <strong className="font-mono">{stu.studentId}</strong></div>
                    <div><span className="text-slate-400">Mobile:</span> <strong>{stu.primaryMobile || '—'}</strong></div>
                    <div><span className="text-slate-400">Status:</span> <strong>{stu.currentStatus || 'Active'}</strong></div>
                    <div><span className="text-slate-400">Course:</span> <strong>{stu.coursePackage || stu.vehicleType || '—'}</strong></div>
                    <div><span className="text-slate-400">Next Action:</span> <strong>{stu.nextAction || '—'}</strong></div>
                    {stu.address?.place && (
                      <div className="sm:col-span-2"><span className="text-slate-400">Place:</span> <strong>{stu.address.place}</strong></div>
                    )}
                    {stu.notes && (
                      <div className="sm:col-span-2"><span className="text-slate-400">Office Notes:</span> <span>{stu.notes}</span></div>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Need to reset or change your login password? Please contact office staff.
                  </p>
                </div>

                <form
                  onSubmit={handleDocSubmit}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2.5"
                >
                  <h3 className="font-bold text-sm">My Documents ({(portal?.documents || []).length})</h3>
                  {(portal?.documents || []).length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {portal.documents.map((d) => (
                        <div
                          key={d._id}
                          className="p-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded flex items-center justify-between"
                        >
                          <span className="font-semibold">{d.documentType}</span>
                          <span
                            className={`text-[11px] font-bold ${
                              d.verificationStatus === 'Verified'
                                ? 'text-emerald-600'
                                : d.verificationStatus === 'Rejected'
                                ? 'text-red-600'
                                : 'text-amber-600'
                            }`}
                          >
                            {d.verificationStatus || 'Pending'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={docForm.documentType}
                      onChange={(e) => setDocForm({ ...docForm, documentType: e.target.value })}
                      className="px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                    >
                      <option value="Aadhaar / ID">Aadhaar / ID</option>
                      <option value="Photo">Photo</option>
                      <option value="Address Proof">Address Proof</option>
                      <option value="SSLC / Age Proof">SSLC / Age Proof</option>
                      <option value="Medical Certificate (Form 1A)">Medical Certificate (Form 1A)</option>
                      <option value="Existing Licence">Existing Licence</option>
                    </select>
                    <input
                      type="text"
                      value={docForm.documentNumber}
                      onChange={(e) => setDocForm({ ...docForm, documentNumber: e.target.value })}
                      placeholder="Document Ref No (optional)"
                      className="px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                    />
                  </div>
                  <button type="submit" className="w-full py-2 bg-slate-800 text-white rounded-lg font-bold">
                    Submit Document for Verification
                  </button>
                </form>

                <form
                  onSubmit={handleSupportSubmit}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-2.5"
                >
                  <h3 className="font-bold text-sm">Help & Support • BENZ Office</h3>
                  <select
                    value={supportForm.category}
                    onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                  >
                    <option value="Training">Training</option>
                    <option value="Scheduling">Scheduling</option>
                    <option value="Fees / Payment">Fees / Payment</option>
                    <option value="Documentation">Documentation</option>
                    <option value="Licence Service">Licence Service</option>
                    <option value="Other">Other</option>
                  </select>
                  <textarea
                    rows={2}
                    required
                    value={supportForm.description}
                    onChange={(e) => setSupportForm({ ...supportForm, description: e.target.value })}
                    placeholder="Write your question or support request..."
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="flex-1 py-2 bg-red-600 text-white rounded-lg font-bold">
                      Send Support Ticket
                    </button>
                    <a
                      href="tel:+917992400071"
                      className="px-3 py-2 bg-slate-800 text-white rounded-lg font-bold flex items-center gap-1"
                    >
                      <Phone size={13} /> Call Office
                    </a>
                  </div>
                </form>
              </div>
            )}
          </>
        )}
      </div>

      {/* Official Fee Payment Receipt Modal */}
      <ReceiptModal
        isOpen={Boolean(selectedReceipt)}
        onClose={() => setSelectedReceipt(null)}
        payment={
          selectedReceipt
            ? {
                ...selectedReceipt,
                feeBreakdown:
                  selectedReceipt.feeBreakdown ||
                  (app?.feeStructure?.packageFee
                    ? {
                        packageFee: app.feeStructure.packageFee,
                        rtoServiceFee: app.feeStructure.rtoServiceFee || 0,
                        retestFee: app.feeStructure.retestFee || 0,
                        otherCharges: app.feeStructure.otherCharges || 0,
                        discount: app.feeStructure.discount || 0,
                        netPayable: feeTotal,
                        balanceDue: feeDue
                      }
                    : undefined)
              }
            : null
        }
        student={{
          ...stu,
          totalFee: feeTotal,
          paidAmount: feePaid,
          advanceAmount: 0
        }}
      />

      {/* Practice Quiz Modal */}
      <Modal isOpen={quizOpen} onClose={() => setQuizOpen(false)} title="LL Practice Quiz">
        {quizIdx < QUIZ.length ? (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between font-bold text-slate-500">
              <span>Question {quizIdx + 1} / {QUIZ.length}</span>
              <span>Score: {quizScore}</span>
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{QUIZ[quizIdx].q}</p>
            <div className="space-y-2">
              {QUIZ[quizIdx].o.map((opt, idx) => (
                <button
                  key={opt}
                  disabled={quizAns !== null}
                  onClick={() => {
                    setQuizAns(idx);
                    if (idx === QUIZ[quizIdx].a) setQuizScore((s) => s + 1);
                  }}
                  className={`w-full text-left p-3 rounded-lg border font-semibold ${
                    quizAns === null
                      ? 'border-slate-300 hover:bg-slate-50'
                      : idx === QUIZ[quizIdx].a
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : quizAns === idx
                      ? 'border-red-500 bg-red-50 text-red-900'
                      : 'border-slate-200 opacity-60'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            {quizAns !== null && (
              <button
                onClick={() => {
                  setQuizIdx((i) => i + 1);
                  setQuizAns(null);
                }}
                className="w-full py-2 bg-red-600 text-white rounded-lg font-bold"
              >
                Next
              </button>
            )}
          </div>
        ) : (
          <div className="text-center space-y-3 py-4">
            <Award size={36} className="mx-auto text-emerald-500" />
            <h3 className="text-lg font-black">Score: {quizScore} / {QUIZ.length}</h3>
            <button
              onClick={() => setQuizOpen(false)}
              className="px-5 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold"
            >
              Done
            </button>
          </div>
        )}
      </Modal>
    </MainLayout>
  );
};

export default StudentPortalPage;
