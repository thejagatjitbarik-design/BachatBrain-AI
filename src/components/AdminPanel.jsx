import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  KeyRound,
  MessageSquare,
  Power,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, formatINR } from '../api.js';

export function AdminPanel({ month, currentUserId, onOpenAISettings }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'deficit' | 'healthy'
  const [inspecting, setInspecting] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminOverview(month);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function handleInspectUser(userId) {
    setInspectLoading(true);
    try {
      const details = await api.getAdminUserDetails(userId, month);
      setInspecting(details);
    } catch (err) {
      alert(err.message);
    } finally {
      setInspectLoading(false);
    }
  }

  async function handleToggleActive(user) {
    try {
      await api.updateAdminUser(user.id, { is_active: !user.is_active });
      await loadOverview();
      if (inspecting?.user?.id === user.id) {
        await handleInspectUser(user.id);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleResetPasswordSubmit(e) {
    e.preventDefault();
    if (!resetTargetUser || resetPasswordVal.length < 4) return;
    try {
      await api.updateAdminUser(resetTargetUser.id, { newPassword: resetPasswordVal });
      setResetTargetUser(null);
      setResetPasswordVal('');
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleConfirmDeleteUser() {
    if (!deleteTargetUser) return;
    try {
      await api.deleteAdminUser(deleteTargetUser.id);
      if (inspecting?.user?.id === deleteTargetUser.id) {
        setInspecting(null);
      }
      setDeleteTargetUser(null);
      await loadOverview();
    } catch (err) {
      alert(err.message);
    }
  }

  if (loading || !data) {
    return (
      <div className="py-16 text-center text-sm text-slate-400">
        Loading Admin Command Center...
      </div>
    );
  }

  const filteredUsers = data.users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.phone.includes(search.trim());
    if (!matchesSearch) return false;
    if (filterMode === 'deficit') {
      return u.metrics.projectedMonthlySurplus < 0 || u.metrics.criticalAlertsCount > 0;
    }
    if (filterMode === 'healthy') {
      return u.metrics.projectedMonthlySurplus >= 0 && u.metrics.criticalAlertsCount === 0;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-amber-950/50 via-slate-900 to-slate-900 border border-amber-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-semibold uppercase tracking-wider">
            <Shield className="w-4 h-4" />
            Admin Control Panel · Storage: {data.storage === 'mongodb' ? 'MongoDB Atlas (Persistent)' : 'Local SQLite'}
          </div>
          <h2 className="text-xl font-bold text-white mt-1">
            Monitor All Registered Users, Cashflows, Alerts & AI Chats
          </h2>
        </div>

        <button
          onClick={onOpenAISettings}
          className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          Configure Global OpenAI Key
        </button>
      </div>

      {/* Global Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Registered Users</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2">{data.stats.totalUsers}</div>
          <div className="text-xs text-slate-400 mt-1">
            Salaried: {data.stats.salariedUsers} · Gig: {data.stats.gigUsers} · Active:{' '}
            {data.stats.activeUsers}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Users in Deficit / Alert</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-400 mt-2">
            {data.stats.usersInDeficit}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Out of {data.stats.totalUsers} registered users
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Combined Monthly Income</div>
          <div className="text-2xl font-bold text-emerald-400 mt-2">
            {formatINR(data.stats.totalCombinedIncome)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Month: {data.month}</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Combined Outflow vs Net</div>
          <div className="text-2xl font-bold text-amber-300 mt-2">
            {formatINR(data.stats.totalCombinedOutflow)}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Net combined:{' '}
            <span
              className={
                data.stats.totalCombinedSurplus >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }
            >
              {formatINR(data.stats.totalCombinedSurplus)}
            </span>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by user name or mobile number..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:border-amber-400 outline-none"
            />
          </div>

          <div className="flex gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs">
            {[
              { id: 'all', label: 'All Accounts' },
              { id: 'deficit', label: 'In Deficit / Alert' },
              { id: 'healthy', label: 'On Track' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilterMode(f.id)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                  filterMode === f.id ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 pr-3">User & Mobile</th>
                <th className="py-2.5 px-2">Role / Mode</th>
                <th className="py-2.5 px-2">Proj. Income</th>
                <th className="py-2.5 px-2">Fixed Bills</th>
                <th className="py-2.5 px-2">Logged Spend</th>
                <th className="py-2.5 px-2">Proj. Balance</th>
                <th className="py-2.5 px-2">Entries / Alerts</th>
                <th className="py-2.5 pl-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No users match this filter yet.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        {u.name}
                        {u.role === 'admin' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            ADMIN
                          </span>
                        )}
                        {!u.is_active && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                            Disabled
                          </span>
                        )}
                      </div>
                      <div className="text-slate-400">{u.phone}</div>
                    </td>
                    <td className="py-3 px-2">
                      <div className="text-slate-200">{u.primaryProfile?.role_label || '-'}</div>
                      <div className="text-[11px] text-slate-500">
                        {u.primaryProfile?.income_mode === 'daily_gig' ? 'Daily Gig' : 'Salaried'}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-emerald-300 font-medium">
                      {formatINR(u.metrics.projectedMonthlyIncome)}
                    </td>
                    <td className="py-3 px-2 text-amber-300">
                      {formatINR(u.metrics.totalFixedMonthly)}
                    </td>
                    <td className="py-3 px-2 text-rose-300">
                      {formatINR(u.metrics.loggedMonthlyVariable)}
                    </td>
                    <td className="py-3 px-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          u.metrics.projectedMonthlySurplus < 0
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {u.metrics.projectedMonthlySurplus >= 0 ? '+' : ''}
                        {formatINR(u.metrics.projectedMonthlySurplus)}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-slate-300">
                      {u.metrics.entriesCount} logs ·{' '}
                      <span
                        className={
                          u.metrics.criticalAlertsCount > 0 ? 'text-rose-300 font-semibold' : ''
                        }
                      >
                        {u.metrics.alertsCount} alerts
                      </span>
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleInspectUser(u.id)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-medium inline-flex items-center gap-1 cursor-pointer"
                          title="Inspect all user data, entries, alerts & AI chats"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect
                        </button>
                        <button
                          onClick={() => {
                            setResetTargetUser(u);
                            setResetPasswordVal('');
                          }}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                          title="Reset Password / PIN"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {u.id !== currentUserId && (
                          <>
                            <button
                              onClick={() => handleToggleActive(u)}
                              className={`p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer ${
                                u.is_active ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                              title={u.is_active ? 'Disable account' : 'Enable account'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTargetUser(u)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 cursor-pointer"
                              title="Delete user"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reset Password In-App Modal */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPasswordSubmit}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Reset User Password</h3>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Set a new password/PIN for <strong className="text-white">{resetTargetUser.name}</strong> ({resetTargetUser.phone}):
            </p>
            <input
              type="password"
              required
              minLength={4}
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              placeholder="New password (min 4 chars)"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950 cursor-pointer"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="text-base font-semibold text-rose-300">Delete Account?</h3>
            <p className="text-xs text-slate-300">
              Permanently remove <strong>{deleteTargetUser.name}</strong> ({deleteTargetUser.phone}) and all their entries?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rose-500 text-white cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Full User Inspection Modal */}
      {(inspectLoading || inspecting) && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[88vh] overflow-y-auto p-6 shadow-2xl space-y-5">
            {inspectLoading ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Loading full user ledger...
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <div className="text-xs text-amber-300 font-semibold uppercase">
                      Admin Full Inspection · Month {inspecting.month}
                    </div>
                    <h3 className="text-xl font-bold text-white mt-0.5">
                      {inspecting.user.name} · {inspecting.user.phone}
                    </h3>
                    <div className="text-xs text-slate-400 mt-1">
                      Registered: {inspecting.user.created_at} · Last Login:{' '}
                      {inspecting.user.last_login_at || 'Never'} · Email:{' '}
                      {inspecting.user.email || 'None'}
                    </div>
                  </div>
                  <button
                    onClick={() => setInspecting(null)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {inspecting.profiles.map((bundle) => (
                  <div
                    key={bundle.summary.profile.id}
                    className="space-y-4 bg-slate-950/60 border border-slate-800 rounded-2xl p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-white">
                          {bundle.summary.profile.name} ({bundle.summary.profile.role_label})
                        </h4>
                        <p className="text-xs text-slate-400">
                          Mode: {bundle.summary.profile.income_mode} · Savings Goal:{' '}
                          {formatINR(bundle.summary.profile.savings_goal_monthly)}
                        </p>
                      </div>
                      <div className="flex gap-3 text-xs">
                        <span className="text-emerald-300">
                          Income: {formatINR(bundle.summary.projections.projectedMonthlyIncome)}
                        </span>
                        <span className="text-rose-300">
                          Outflow: {formatINR(bundle.summary.projections.projectedMonthlyOutflow)}
                        </span>
                        <span
                          className={
                            bundle.summary.projections.projectedMonthlySurplus >= 0
                              ? 'text-emerald-400 font-bold'
                              : 'text-rose-400 font-bold'
                          }
                        >
                          Balance: {formatINR(bundle.summary.projections.projectedMonthlySurplus)}
                        </span>
                      </div>
                    </div>

                    {/* Alerts */}
                    {bundle.summary.alerts.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-300">Active Alerts</div>
                        {bundle.summary.alerts.map((a) => (
                          <div
                            key={a.id}
                            className="text-xs px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center gap-2"
                          >
                            {a.severity === 'success' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                            )}
                            <span>
                              <strong>{a.title}:</strong> {a.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Fixed Bills */}
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                        <div className="text-xs font-semibold text-amber-300 mb-2">
                          Fixed Monthly Bills ({bundle.summary.fixedExpenses.length})
                        </div>
                        {bundle.summary.fixedExpenses.length === 0 ? (
                          <div className="text-xs text-slate-500">No fixed bills added.</div>
                        ) : (
                          <ul className="space-y-1.5 text-xs">
                            {bundle.summary.fixedExpenses.map((f) => (
                              <li key={f.id} className="flex justify-between">
                                <span className="text-slate-200">
                                  {f.title} ({f.category})
                                </span>
                                <span className="text-amber-300 font-medium">
                                  {formatINR(f.monthly_amount)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Daily Entries */}
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 max-h-56 overflow-y-auto">
                        <div className="text-xs font-semibold text-sky-300 mb-2">
                          Daily Income & Expense Logs ({bundle.entries.length})
                        </div>
                        {bundle.entries.length === 0 ? (
                          <div className="text-xs text-slate-500">No daily entries logged.</div>
                        ) : (
                          <ul className="space-y-1.5 text-xs">
                            {bundle.entries.map((e) => (
                              <li key={e.id} className="flex justify-between gap-2">
                                <span className="text-slate-300 truncate">
                                  {e.entry_date} · {e.title}
                                </span>
                                <span
                                  className={
                                    e.entry_type === 'income'
                                      ? 'text-emerald-300 font-medium shrink-0'
                                      : 'text-rose-300 font-medium shrink-0'
                                  }
                                >
                                  {e.entry_type === 'income' ? '+' : '-'}
                                  {formatINR(e.amount)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* AI Chat History */}
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                      <div className="text-xs font-semibold text-emerald-300 mb-2 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        User&apos;s AI Savings Chat History ({bundle.chatHistory.length})
                      </div>
                      {bundle.chatHistory.length === 0 ? (
                        <div className="text-xs text-slate-500">No AI chat messages yet.</div>
                      ) : (
                        <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
                          {bundle.chatHistory.map((m) => (
                            <div
                              key={m.id}
                              className={`p-2 rounded-lg ${
                                m.role === 'user'
                                  ? 'bg-slate-800 text-white'
                                  : 'bg-emerald-950/40 text-emerald-100 border border-emerald-500/20'
                              }`}
                            >
                              <strong className="uppercase text-[10px] opacity-75 mr-2">
                                {m.role}:
                              </strong>
                              <span className="whitespace-pre-wrap">{m.content}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
