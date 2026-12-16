import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Calendar, CheckCircle2, Clock, User, X, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSchedules, updateSchedule } from '../services/classService';

const STAFF_ROLES = ['Superadmin', 'Admin', 'Manager', 'Staff'];
const DISMISS_KEY = 'benz_dismissed_class_requests';

const StudentRequestPopup = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState('');

  const isOfficeStaff = STAFF_ROLES.includes(user?.role);

  useEffect(() => {
    if (!isOfficeStaff) return;

    let cancelled = false;
    const loadPendingRequests = async () => {
      try {
        const res = await getSchedules({ status: 'Requested', all: 'true' });
        const list = Array.isArray(res) ? res : res?.schedules || [];
        if (cancelled || list.length === 0) return;

        const signature = list.map((r) => r._id).sort().join(',');
        const dismissedSig = sessionStorage.getItem(DISMISS_KEY);
        setRequests(list);
        if (dismissedSig !== signature) {
          setOpen(true);
        }
      } catch {
        // Silent fail so background check never interrupts navigation
      }
    };

    loadPendingRequests();
    return () => {
      cancelled = true;
    };
  }, [isOfficeStaff, user?._id]);

  const handleDismiss = () => {
    const signature = requests.map((r) => r._id).sort().join(',');
    sessionStorage.setItem(DISMISS_KEY, signature);
    setOpen(false);
  };

  const handleDecision = async (id, nextStatus) => {
    try {
      setBusyId(id);
      await updateSchedule(id, { status: nextStatus });
      const remaining = requests.filter((r) => r._id !== id);
      setRequests(remaining);
      if (remaining.length === 0) {
        sessionStorage.removeItem(DISMISS_KEY);
        setOpen(false);
      }
    } catch (err) {
      alert(err.message || 'Failed to update class request');
    } finally {
      setBusyId('');
    }
  };

  const handleOpenTimetable = () => {
    handleDismiss();
    navigate('/classes?tab=schedules');
  };

  if (!isOfficeStaff || !open || requests.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500 text-white shadow-xs">
              <Bell size={18} />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                New Student Class {requests.length === 1 ? 'Request' : 'Requests'} ({requests.length})
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Pending office approval for training slot booking
              </p>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-700/60 transition"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Request List */}
        <div className="max-h-80 overflow-y-auto p-4 space-y-3">
          {requests.map((sch) => {
            const student = sch.students?.[0];
            const formattedDate = sch.date
              ? new Date(sch.date).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric'
                })
              : '—';

            return (
              <div
                key={sch._id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                      <User size={14} className="text-slate-400 shrink-0" />
                      <span>{student?.fullName || 'Student'}</span>
                      {student?.studentId && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          ({student.studentId})
                        </span>
                      )}
                    </div>
                    {sch.batch?.name && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Batch: <span className="font-semibold text-slate-700 dark:text-slate-300">{sch.batch.name}</span>
                      </p>
                    )}
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                    Requested
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={13} className="text-slate-400" />
                    {formattedDate}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock size={13} className="text-slate-400" />
                    {sch.timeSlot}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-[11px] font-semibold">
                    {sch.classType}
                  </span>
                </div>

                {sch.remarks && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    {sch.remarks}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    disabled={busyId === sch._id}
                    onClick={() => handleDecision(sch._id, 'Cancelled')}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 flex items-center gap-1 disabled:opacity-50"
                  >
                    <XCircle size={13} />
                    <span>Reject</span>
                  </button>
                  <button
                    disabled={busyId === sch._id}
                    onClick={() => handleDecision(sch._id, 'Approved')}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 flex items-center gap-1 shadow-xs disabled:opacity-50"
                  >
                    <CheckCircle2 size={13} />
                    <span>{busyId === sch._id ? 'Saving...' : 'Approve'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-700">
          <button
            onClick={handleDismiss}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            Remind Later
          </button>
          <button
            onClick={handleOpenTimetable}
            className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white transition"
          >
            Open Class Timetable
          </button>
        </div>
      </div>
    </div>
  );
};

export default StudentRequestPopup;
