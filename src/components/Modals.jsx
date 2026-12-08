import React, { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, ShieldCheck, UserX, X } from 'lucide-react';

export function ProfileModal({ isOpen, onClose, onSave, initialProfile = null }) {
  const [name, setName] = useState('');
  const [roleLabel, setRoleLabel] = useState('');
  const [incomeMode, setIncomeMode] = useState('salaried');
  const [monthlySalary, setMonthlySalary] = useState('0');
  const [dailyTarget, setDailyTarget] = useState('0');
  const [savingsGoal, setSavingsGoal] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialProfile) {
      setName(initialProfile.name || '');
      setRoleLabel(initialProfile.role_label || '');
      setIncomeMode(initialProfile.income_mode || 'salaried');
      setMonthlySalary(String(initialProfile.monthly_salary || 0));
      setDailyTarget(String(initialProfile.daily_income_target || 0));
      setSavingsGoal(String(initialProfile.savings_goal_monthly || 0));
    } else {
      setName('');
      setRoleLabel('Personal Budget');
      setIncomeMode('salaried');
      setMonthlySalary('0');
      setDailyTarget('0');
      setSavingsGoal('0');
    }
    setError('');
  }, [initialProfile, isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        name,
        role_label: roleLabel,
        income_mode: incomeMode,
        monthly_salary: incomeMode === 'salaried' ? Number(monthlySalary) : 0,
        daily_income_target: incomeMode === 'daily_gig' ? Number(dailyTarget) : 0,
        savings_goal_monthly: Number(savingsGoal),
      };
      await onSave(payload, initialProfile?.id);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-white">
            {initialProfile ? 'Edit Profile Settings' : 'Create New Income Profile'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Person Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rahul Kumar"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Work / Role</label>
              <input
                type="text"
                value={roleLabel}
                onChange={(e) => setRoleLabel(e.target.value)}
                placeholder="e.g. Swiggy Partner / Job"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Income Pattern</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIncomeMode('salaried')}
                className={`p-2.5 rounded-xl border text-left text-xs transition ${
                  incomeMode === 'salaried'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                <div className="font-semibold">Fixed Monthly Salary</div>
                <div className="opacity-80 mt-0.5">Monthly job / fixed income</div>
              </button>
              <button
                type="button"
                onClick={() => setIncomeMode('daily_gig')}
                className={`p-2.5 rounded-xl border text-left text-xs transition ${
                  incomeMode === 'daily_gig'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                <div className="font-semibold">Daily Gig / Variable</div>
                <div className="opacity-80 mt-0.5">Daily payout / delivery work</div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {incomeMode === 'salaried' ? (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Monthly Salary (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={monthlySalary}
                  onChange={(e) => setMonthlySalary(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Daily Earning Target (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={dailyTarget}
                  onChange={(e) => setDailyTarget(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">Monthly Savings Goal (₹)</label>
              <input
                type="number"
                min="0"
                value={savingsGoal}
                onChange={(e) => setSavingsGoal(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          {error && <div className="text-xs text-rose-400">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-50"
            >
              {saving ? 'Saving...' : initialProfile ? 'Save Changes' : 'Create Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AISettingsModal({ isOpen, onClose, aiConfig, onSave }) {
  const [apiKey, setApiKey] = useState('');
  const [projectId, setProjectId] = useState('');
  const [model, setModel] = useState('gpt-4o-mini');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (aiConfig) {
      setProjectId(aiConfig.projectId || '');
      setModel(aiConfig.model || 'gpt-4o-mini');
      setApiKey('');
      setStatusMsg('');
    }
  }, [aiConfig, isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    try {
      await onSave({ apiKey, projectId, model });
      setStatusMsg('AI settings saved!');
      setApiKey('');
      setTimeout(onClose, 700);
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-semibold text-white">OpenAI Brain Settings</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mb-4 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            Status:{' '}
            <span className="font-semibold text-emerald-300">
              {aiConfig?.isConfigured ? `Connected (${aiConfig.maskedKey})` : 'Not Configured'}
            </span>
            <p className="text-slate-400 mt-1">
              Keys are stored strictly on your local machine (SQLite / local .env) and are never pushed to GitHub.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              OpenAI API Key (leave blank to keep existing key)
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-proj-..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">OpenAI Project ID (optional)</label>
            <input
              type="text"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="proj_..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Model</label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
            >
              <option value="gpt-4o-mini">gpt-4o-mini (Fast & Low Cost)</option>
              <option value="gpt-4o">gpt-4o (Deep Reasoning)</option>
              <option value="gpt-4.1-mini">gpt-4.1-mini</option>
            </select>
          </div>

          {statusMsg && <div className="text-xs text-emerald-300">{statusMsg}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeleteAccountModal({ isOpen, onClose, user, onConfirmDelete }) {
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen || !user) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setDeleting(true);
    try {
      await onConfirmDelete(password);
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-400">
            <UserX className="w-5 h-5" />
            <h3 className="text-lg font-semibold text-white">Delete My Account</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-100 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            This will permanently delete <strong>{user.name}</strong> ({user.phone}) and all your fixed bills, daily income/expense entries, and AI chat history. This action cannot be undone.
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Enter your current password / PIN to confirm *
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Current password"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-rose-500 outline-none"
            />
          </div>

          {error && <div className="text-xs text-rose-400">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleting || !password}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-rose-500 hover:bg-rose-400 text-white disabled:opacity-50 cursor-pointer"
            >
              {deleting ? 'Deleting...' : 'Permanently Delete Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
