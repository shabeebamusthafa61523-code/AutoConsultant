import React, { useEffect, useMemo, useState } from 'react';
import MainLayout from '../../layouts/MainLayout';
import Navbar from '../../components/Navbar';
import { useAuth } from '../../context/AuthContext';
import {
  getAllPermissions,
  updateRolePermissions,
  resetRolePermissions,
  updateUserPermissions,
  resetUserPermissions,
} from '../../services/permissionService';
import { Shield, RotateCcw, Save, CheckCircle2, AlertCircle, Lock, Users, UserCog, Search } from 'lucide-react';

const PermissionConfigPage = () => {
  const { refreshPermissions } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [mode, setMode] = useState('role'); // 'role' | 'user'
  const [rolesList, setRolesList] = useState(['Admin', 'Manager', 'Staff', 'Instructor', 'Student']);
  const [pageDefs, setPageDefs] = useState([]);
  const [actionDefs, setActionDefs] = useState([]);
  const [roleConfigs, setRoleConfigs] = useState({});
  const [selectedRole, setSelectedRole] = useState('Staff');

  const [usersList, setUsersList] = useState([]);
  const [userOverrides, setUserOverrides] = useState({});
  const [selectedUserId, setSelectedUserId] = useState('');
  const [userSearch, setUserSearch] = useState('');

  const fetchAll = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAllPermissions();
      setRolesList(data.configurableRoles || ['Admin', 'Manager', 'Staff', 'Instructor', 'Student']);
      setPageDefs(data.pageDefinitions || []);
      setActionDefs(data.actionDefinitions || []);
      setRoleConfigs(data.roles || {});
      setUsersList(data.users || []);
      setUserOverrides(data.userOverrides || {});
      if (data.configurableRoles?.length && !data.configurableRoles.includes(selectedRole)) {
        setSelectedRole(data.configurableRoles[0]);
      }
      if (data.users?.length && !selectedUserId) {
        setSelectedUserId(String(data.users[0]._id));
      }
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to load permissions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const selectedUser = useMemo(
    () => usersList.find((u) => String(u._id) === String(selectedUserId)) || null,
    [usersList, selectedUserId]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q)
    );
  }, [usersList, userSearch]);

  const currentConfig =
    mode === 'user'
      ? userOverrides[selectedUserId] || { pages: {}, actions: {} }
      : roleConfigs[selectedRole] || { pages: {}, actions: {} };

  const targetLabel =
    mode === 'user' ? (selectedUser ? `${selectedUser.name} (${selectedUser.role})` : 'User') : selectedRole;

  const groupedActions = useMemo(() => {
    const groups = {};
    actionDefs.forEach((def) => {
      const g = def.group || 'General';
      if (!groups[g]) groups[g] = [];
      groups[g].push(def);
    });
    return groups;
  }, [actionDefs]);

  const updateCurrentConfig = (updater) => {
    setSuccess('');
    if (mode === 'user') {
      if (!selectedUserId) return;
      setUserOverrides((prev) => ({
        ...prev,
        [selectedUserId]: updater(prev[selectedUserId] || { pages: {}, actions: {} }),
      }));
    } else {
      setRoleConfigs((prev) => ({
        ...prev,
        [selectedRole]: updater(prev[selectedRole] || { pages: {}, actions: {} }),
      }));
    }
  };

  const togglePage = (key) => {
    updateCurrentConfig((cur) => ({
      ...cur,
      pages: { ...(cur.pages || {}), [key]: !cur.pages?.[key] },
    }));
  };

  const toggleAction = (key) => {
    updateCurrentConfig((cur) => ({
      ...cur,
      actions: { ...(cur.actions || {}), [key]: !cur.actions?.[key] },
    }));
  };

  const setAllPages = (val) => {
    const nextPages = {};
    pageDefs.forEach((p) => { nextPages[p.key] = val; });
    updateCurrentConfig((cur) => ({ ...cur, pages: nextPages }));
  };

  const setAllActions = (val) => {
    const nextActions = {};
    actionDefs.forEach((a) => { nextActions[a.key] = val; });
    updateCurrentConfig((cur) => ({ ...cur, actions: nextActions }));
  };

  const handleSave = async () => {
    if (mode === 'user' && !selectedUserId) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (mode === 'user') {
        const updated = await updateUserPermissions(selectedUserId, {
          pages: currentConfig.pages || {},
          actions: currentConfig.actions || {},
        });
        setUserOverrides((prev) => ({ ...prev, [selectedUserId]: updated }));
        setUsersList((prev) =>
          prev.map((u) => (String(u._id) === String(selectedUserId) ? { ...u, hasCustomPermissions: true } : u))
        );
        setSuccess(`Saved permissions for ${selectedUser?.name || 'user'}`);
      } else {
        const updated = await updateRolePermissions(selectedRole, {
          pages: currentConfig.pages || {},
          actions: currentConfig.actions || {},
        });
        setRoleConfigs((prev) => ({ ...prev, [selectedRole]: updated }));
        setSuccess(`Saved permissions for ${selectedRole}`);
      }
      await refreshPermissions();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to save permissions');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (mode === 'user' && !selectedUserId) return;
    setResetting(true);
    setError('');
    setSuccess('');
    try {
      if (mode === 'user') {
        const resetData = await resetUserPermissions(selectedUserId);
        setUserOverrides((prev) => ({ ...prev, [selectedUserId]: resetData }));
        setUsersList((prev) =>
          prev.map((u) => (String(u._id) === String(selectedUserId) ? { ...u, hasCustomPermissions: false } : u))
        );
        setSuccess(`Reset ${selectedUser?.name || 'user'} to role defaults`);
      } else {
        const resetData = await resetRolePermissions(selectedRole);
        setRoleConfigs((prev) => ({ ...prev, [selectedRole]: resetData }));
        setSuccess(`Reset ${selectedRole} to default permissions`);
      }
      await refreshPermissions();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to reset permissions');
    } finally {
      setResetting(false);
    }
  };

  return (
    <MainLayout>
      <Navbar title="Permission Configuration" />
      <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 flex items-center justify-center">
              <Shield size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Permission Configuration
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Lock size={12} />
                <span>Superadmin always has full access</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleReset}
              disabled={loading || resetting || saving || (mode === 'user' && !selectedUserId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw size={14} />
              {resetting ? 'Resetting...' : mode === 'user' ? 'Reset to Role' : 'Reset Defaults'}
            </button>
            <button
              onClick={handleSave}
              disabled={loading || saving || resetting || (mode === 'user' && !selectedUserId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              <Save size={14} />
              {saving ? 'Saving...' : `Save ${mode === 'user' ? (selectedUser?.name || 'User') : selectedRole}`}
            </button>
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-medium">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
            <CheckCircle2 size={16} />
            <span>{success}</span>
          </div>
        )}

        {/* Mode Switcher + Target Selector */}
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('role');
                  setSuccess('');
                  setError('');
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold transition ${
                  mode === 'role'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Users size={14} />
                By Role
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('user');
                  setSuccess('');
                  setError('');
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold transition ${
                  mode === 'user'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <UserCog size={14} />
                By User ({usersList.length})
              </button>
            </div>

            {mode === 'user' && (
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            )}
          </div>

          {mode === 'role' ? (
            <div className="flex flex-wrap gap-2">
              {rolesList.map((role) => {
                const active = selectedRole === role;
                return (
                  <button
                    key={role}
                    onClick={() => {
                      setSelectedRole(role);
                      setSuccess('');
                      setError('');
                    }}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition border ${
                      active
                        ? 'bg-slate-900 dark:bg-red-600 text-white border-slate-900 dark:border-red-600 shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-xs text-slate-500 py-2">No matching system users found.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
              {filteredUsers.map((u) => {
                const active = String(u._id) === String(selectedUserId);
                return (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(String(u._id));
                      setSuccess('');
                      setError('');
                    }}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition ${
                      active
                        ? 'bg-slate-900 dark:bg-red-600 text-white border-slate-900 dark:border-red-600 shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{u.name}</div>
                      <div className={`text-[11px] truncate ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                        @{u.username} · {u.role}
                      </div>
                    </div>
                    {u.hasCustomPermissions && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        Custom
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading ? (
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-10 text-center text-sm text-slate-500">
            Loading permissions...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Page Access */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-2.5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Page Access ({targetLabel})
                </h2>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setAllPages(true)}
                    className="text-emerald-600 hover:underline"
                  >
                    Allow All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setAllPages(false)}
                    className="text-slate-500 hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {pageDefs.map((p) => {
                  const enabled = Boolean(currentConfig.pages?.[p.key]);
                  return (
                    <label
                      key={p.key}
                      className="flex items-center justify-between py-2.5 cursor-pointer select-none"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {p.label}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">{p.path}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => togglePage(p.key)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            enabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Button & Action Permissions */}
            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-2.5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Button & Action Access ({targetLabel})
                </h2>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setAllActions(true)}
                    className="text-emerald-600 hover:underline"
                  >
                    Allow All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setAllActions(false)}
                    className="text-slate-500 hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {Object.entries(groupedActions).map(([groupName, items]) => (
                  <div key={groupName} className="space-y-1.5">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {groupName}
                    </h3>
                    <div className="rounded-lg border border-slate-100 dark:border-slate-700/70 divide-y divide-slate-100 dark:divide-slate-700/60 px-3">
                      {items.map((a) => {
                        const enabled = Boolean(currentConfig.actions?.[a.key]);
                        return (
                          <label
                            key={a.key}
                            className="flex items-center justify-between py-2 cursor-pointer select-none"
                          >
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {a.label}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              onClick={() => toggleAction(a.key)}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  enabled ? 'translate-x-4.5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
};

export default PermissionConfigPage;
