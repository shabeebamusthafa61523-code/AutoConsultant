import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { exportCurrentPageToPdf } from '../utils/pagePdfExporter';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { globalSearch } from '../services/studentService';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead
} from '../services/notificationService';
import {
  getStudentNotifications,
  markStudentNotificationRead,
  markAllStudentNotificationsRead
} from '../services/studentPortalService';
import {
  Sun,
  Moon,
  Search,
  X,
  User,
  Layers,
  ChevronRight,
  Phone,
  AlertCircle,
  Loader2,
  Bell,
  CheckCheck,
  FileDown
} from 'lucide-react';

const STAFF_ROLES = ['Superadmin', 'Admin', 'Manager', 'Staff'];

const formatTimeAgo = (iso) => {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

const Navbar = ({ title }) => {
  const { isDark, toggleTheme } = useTheme();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [exportingPdf, setExportingPdf] = useState(false);

  const isOfficeStaff = STAFF_ROLES.includes(user?.role);
  const isStudentUser = user?.role === 'Student';
  const isInstructorUser = user?.role === 'Instructor';
  const showNotifications = isOfficeStaff || isStudentUser || isInstructorUser;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchContainerRef = useRef(null);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  // Debounced search query
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 2) {
      setSearchResults([]);
      setDropdownOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        const res = await globalSearch(searchQuery.trim());
        setSearchResults(res.results || []);
        setDropdownOpen(true);
      } catch (err) {
        console.error('Global search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Poll notifications for office staff and students
  useEffect(() => {
    if (!showNotifications) return;
    let active = true;
    const loadNotifs = async () => {
      try {
        const res = isStudentUser
          ? await getStudentNotifications({ limit: 30 })
          : await getNotifications({ limit: 30 });
        if (!active) return;
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      } catch {
        // Ignore background polling errors
      }
    };
    loadNotifs();
    const interval = setInterval(loadNotifs, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [showNotifications, isStudentUser]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNotificationClick = async (item) => {
    try {
      if (!item.isRead) {
        if (isStudentUser) {
          await markStudentNotificationRead(item._id);
        } else {
          await markNotificationRead(item._id);
        }
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch {
      // Ignore read error
    }
    setNotifOpen(false);
    if (item.link) navigate(item.link);
  };

  const handleMarkAllRead = async () => {
    try {
      if (isStudentUser) {
        await markAllStudentNotificationsRead();
      } else {
        await markAllNotificationsRead();
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const handleSelectResult = (item) => {
    setDropdownOpen(false);
    setSearchQuery('');
    if (item.studentMongoId) {
      navigate(`/students/${item.studentMongoId}`);
    }
  };

  return (
    <header className="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-6 py-3 flex items-center justify-between shadow-xs transition-colors duration-200 sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
          {title}
        </h2>
      </div>

      {/* Global Real-Time Search Bar */}
      <div ref={searchContainerRef} className="relative flex-1 max-w-md mx-4 hidden md:block">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={() => searchQuery.length >= 2 && setDropdownOpen(true)}
            placeholder="Search candidate by Name, Phone, Student ID, App ID, LL, DL..."
            className="w-full pl-9 pr-8 py-1.5 bg-slate-100 dark:bg-slate-700/60 border border-slate-200 dark:border-slate-600 rounded-full text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:bg-white dark:focus:bg-slate-900 transition"
          />
          {searchQuery && (
            <button
              onClick={() => { setSearchQuery(''); setDropdownOpen(false); }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Search Results Dropdown Overlay */}
        {dropdownOpen && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-slate-850 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50 animate-in fade-in duration-150">
            <div className="p-2 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center text-[11px] text-slate-400">
              <span className="font-bold uppercase tracking-wider">Search Results</span>
              {isSearching && (
                <span className="flex items-center gap-1 text-red-600">
                  <Loader2 size={11} className="animate-spin" /> Searching...
                </span>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-750">
              {searchResults.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  {isSearching ? 'Searching database...' : `No records found matching "${searchQuery}".`}
                </div>
              ) : (
                searchResults.map((item, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleSelectResult(item)}
                    className="p-3 hover:bg-slate-50 dark:hover:bg-slate-700/50 cursor-pointer transition flex items-center justify-between gap-3 group"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-xs text-slate-900 dark:text-slate-100 group-hover:text-red-600 dark:group-hover:text-red-400 transition truncate">
                          {item.studentName}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-1.5 py-0.2 rounded border border-red-200 dark:border-red-900">
                          {item.studentId}
                        </span>
                        {item.applicationId && item.applicationId !== 'N/A' && (
                          <span className="font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.2 rounded border border-blue-200 dark:border-blue-900">
                            {item.applicationId}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1 font-mono">
                          <Phone size={11} className="text-slate-400" />
                          {item.mobile}
                        </span>
                        <span>&bull;</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {item.currentStatus || 'Registered'}
                        </span>
                        {item.balance !== undefined && (
                          <>
                            <span>&bull;</span>
                            <span className={item.balance > 0 ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'}>
                              Due: ₹{item.balance}
                            </span>
                          </>
                        )}
                      </div>

                      {item.nextAction && item.nextAction !== 'N/A' && (
                        <p className="text-[10px] text-amber-700 dark:text-amber-400 truncate">
                          Next: {item.nextAction}
                        </p>
                      )}
                    </div>

                    <ChevronRight size={15} className="text-slate-400 group-hover:text-red-600 shrink-0 transition" />
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        {/* Notification Bell (Office Staff & Students) */}
        {showNotifications && (
          <div ref={notifRef} className="relative">
            <button
              onClick={() => setNotifOpen((o) => !o)}
              title={isStudentUser ? 'My Notifications' : 'Student & Instructor Notifications'}
              className="relative p-2 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition border border-slate-200 dark:border-slate-600 shadow-xs cursor-pointer"
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
                  <div>
                    <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                      {isStudentUser ? 'My Notifications' : 'Activity Notifications'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isStudentUser
                        ? 'Classes, fees, LL/Test updates & office notices'
                        : isInstructorUser
                          ? 'Assigned classes & student updates'
                          : 'Student & Instructor requests and actions'}
                    </p>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck size={13} />
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/70">
                  {notifications.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n._id}
                        type="button"
                        onClick={() => handleNotificationClick(n)}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-700/40 transition flex items-start gap-2.5 ${
                          !n.isRead ? 'bg-red-50/40 dark:bg-red-950/20' : ''
                        }`}
                      >
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            !n.isRead ? 'bg-red-600' : 'bg-transparent'
                          }`}
                        />
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                n.actorRole === 'Instructor'
                                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                                  : isStudentUser
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                              }`}
                            >
                              {isStudentUser ? (n.category || 'update').toUpperCase() : n.actorRole}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatTimeAgo(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {n.title}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                            {n.message}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Download Current Page PDF */}
        <button
          type="button"
          data-pdf-ignore="true"
          disabled={exportingPdf}
          onClick={async () => {
            try {
              setExportingPdf(true);
              await exportCurrentPageToPdf({
                title: title || 'BENZ CRM',
                routePath: location.pathname
              });
            } finally {
              setExportingPdf(false);
            }
          }}
          title="Download this page as PDF"
          className="px-3 py-1.5 rounded-full bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition flex items-center gap-1.5 border border-red-200 dark:border-red-800 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
        >
          {exportingPdf ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <FileDown size={14} />
          )}
          <span className="hidden sm:inline">{exportingPdf ? 'Exporting...' : 'PDF'}</span>
        </button>

        {/* Light / Dark Mode Toggle */}
        <button
          onClick={toggleTheme}
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-amber-300 hover:bg-slate-200 dark:hover:bg-slate-600 transition flex items-center gap-1.5 border border-slate-200 dark:border-slate-600 text-xs font-bold shadow-xs cursor-pointer"
        >
          {isDark ? (
            <>
              <Sun size={15} className="text-amber-400" />
              <span className="hidden sm:inline">Light</span>
            </>
          ) : (
            <>
              <Moon size={15} className="text-slate-600" />
              <span className="hidden sm:inline">Dark</span>
            </>
          )}
        </button>

        {/* Live Status Badge */}
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-semibold bg-slate-50 dark:bg-slate-900/60 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700">
          <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></span>
          <span className="text-slate-800 dark:text-slate-200">BENZ OS</span>
          <span className="text-slate-400">&bull;</span>
          <span className="text-red-600 font-bold">West Kodur</span>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
