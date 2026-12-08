import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Brain,
  CalendarDays,
  Check,
  CheckCircle2,
  Download,
  Globe,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Repeat,
  Shield,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserPlus,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { api, formatINR, getStoredToken, setStoredToken } from './api.js';
import { getTranslations, LANGUAGES } from './i18n.js';
import { DailyCashflowChart, OutflowBreakdownCard } from './components/Charts.jsx';
import { AISavingsBrain } from './components/AISavingsBrain.jsx';
import { AISettingsModal, DeleteAccountModal, ProfileModal } from './components/Modals.jsx';
import { AuthScreen } from './components/AuthScreen.jsx';
import { AdminPanel } from './components/AdminPanel.jsx';

const QUICK_EXPENSE_PRESETS = [
  { key: 'tiffin', title: 'Morning Tiffin', category: 'tiffin', amount: 40, scope: 'daily' },
  { key: 'lunch', title: 'Lunch', category: 'lunch', amount: 100, scope: 'daily' },
  { key: 'snacks', title: 'Evening Snacks', category: 'snacks', amount: 40, scope: 'daily' },
  { key: 'dinner', title: 'Dinner', category: 'dinner', amount: 100, scope: 'daily' },
  { key: 'home_cooking', title: 'Home Cooking', category: 'home_cooking', amount: 60, scope: 'daily' },
  { key: 'fuel', title: 'Fuel / Petrol', category: 'fuel', amount: 120, scope: 'daily' },
  { key: 'one_time_buy', title: 'One-Time Purchase', category: 'other', amount: 500, scope: 'one_time' },
];

const QUICK_INCOME_PRESETS = [
  { key: 'delivery_earnings', title: 'Swiggy Daily Payout', category: 'delivery_earnings', amount: 700, scope: 'daily' },
  { key: 'delivery_high', title: 'Swiggy High Shift', category: 'delivery_earnings', amount: 900, scope: 'daily' },
  { key: 'bonus_tips', title: 'Incentives & Tips', category: 'bonus_tips', amount: 150, scope: 'one_time' },
  { key: 'side_income', title: 'Side / Extra Work', category: 'side_income', amount: 500, scope: 'one_time' },
];

function getTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getCurrentMonthIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [meta, setMeta] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthIso());
  const [dashboard, setDashboard] = useState(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState('tracker');
  const [activeTab, setActiveTab] = useState('overview');
  const [autoFixRequest, setAutoFixRequest] = useState(null);
  const [toast, setToast] = useState('');
  const [language, setLanguage] = useState(
    () => localStorage.getItem('bachatbrain_lang') || 'en_hi'
  );
  const t = getTranslations(language);

  useEffect(() => {
    localStorage.setItem('bachatbrain_lang', language);
  }, [language]);

  // Quick Entry Form
  const [entryType, setEntryType] = useState('expense');
  const [entryScope, setEntryScope] = useState('daily'); // 'daily' | 'one_time'
  const [entryDate, setEntryDate] = useState(getTodayIso());
  const [entryCategory, setEntryCategory] = useState('tiffin');
  const [entryTitle, setEntryTitle] = useState('Morning Tiffin');
  const [entryAmount, setEntryAmount] = useState('40');
  const [entryNotes, setEntryNotes] = useState('');
  const [submittingEntry, setSubmittingEntry] = useState(false);

  // Add/Edit Fixed Bill Form
  const [showAddFixed, setShowAddFixed] = useState(false);
  const [fixedTitle, setFixedTitle] = useState('');
  const [fixedCat, setFixedCat] = useState('housing');
  const [fixedAmt, setFixedAmt] = useState('');
  const [fixedDueDay, setFixedDueDay] = useState('5');
  const [editingFixedId, setEditingFixedId] = useState(null);
  const [editFixedTitle, setEditFixedTitle] = useState('');
  const [editFixedAmt, setEditFixedAmt] = useState('');

  // Ledger Filter
  const [ledgerFilter, setLedgerFilter] = useState('all');

  // Modals
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }, []);

  const loadDashboard = useCallback(async (profileId, month) => {
    if (!profileId || !month) return;
    setLoadingDash(true);
    try {
      const data = await api.getDashboard(profileId, month);
      setDashboard(data);
    } finally {
      setLoadingDash(false);
    }
  }, []);

  const initializeUserSession = useCallback(
    async (loggedInUser) => {
      setUser(loggedInUser);
      setWorkspaceMode(loggedInUser.role === 'admin' ? 'admin' : 'tracker');
      const [metaRes, profRes] = await Promise.all([api.getMeta(), api.getProfiles()]);
      setMeta(metaRes);
      setProfiles(profRes.profiles);
      setSelectedMonth(metaRes.currentMonth);
      const firstId = profRes.profiles[0]?.id || null;
      setSelectedProfileId(firstId);
      if (firstId) {
        await loadDashboard(firstId, metaRes.currentMonth);
      }
    },
    [loadDashboard]
  );

  useEffect(() => {
    async function bootstrap() {
      try {
        const metaRes = await api.getMeta();
        setMeta(metaRes);
        setSelectedMonth(metaRes.currentMonth);
        if (getStoredToken()) {
          const meRes = await api.me();
          await initializeUserSession(meRes.user);
        }
      } catch {
        setStoredToken('');
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    }
    bootstrap();
  }, [initializeUserSession]);

  useEffect(() => {
    if (user && selectedProfileId && selectedMonth && workspaceMode === 'tracker') {
      loadDashboard(selectedProfileId, selectedMonth);
    }
  }, [user, selectedProfileId, selectedMonth, workspaceMode, loadDashboard]);

  async function handleAuthenticated(token, loggedInUser) {
    setStoredToken(token);
    setAuthChecking(true);
    try {
      await initializeUserSession(loggedInUser);
    } finally {
      setAuthChecking(false);
    }
  }

  function handleLogout() {
    setStoredToken('');
    setUser(null);
    setProfiles([]);
    setDashboard(null);
    setSelectedProfileId(null);
    setAutoFixRequest(null);
  }

  async function handleDeleteOwnAccount(password) {
    await api.deleteMyAccount(password);
    setDeleteAccountOpen(false);
    handleLogout();
  }

  function handleSelectPreset(type, preset) {
    setEntryType(type);
    setEntryScope(preset.scope || 'daily');
    setEntryCategory(preset.category);
    setEntryTitle(preset.title);
    setEntryAmount(String(preset.amount));
  }

  async function handleAddEntry(e) {
    e.preventDefault();
    if (!selectedProfileId) return;
    setSubmittingEntry(true);
    try {
      await api.addEntry(selectedProfileId, {
        entry_date: entryDate,
        entry_type: entryType,
        entry_scope: entryScope,
        category: entryCategory,
        title: entryTitle,
        amount: Number(entryAmount),
        notes: entryNotes,
      });
      setEntryNotes('');
      await loadDashboard(selectedProfileId, selectedMonth);
      showToast(
        `${entryScope === 'one_time' ? 'One-time ' : ''}${entryType === 'income' ? 'Income' : 'Expense'} ${formatINR(entryAmount)} logged!`
      );
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmittingEntry(false);
    }
  }

  async function handleQuickTapLog(type, preset) {
    if (!selectedProfileId) return;
    try {
      await api.addEntry(selectedProfileId, {
        entry_date: entryDate,
        entry_type: type,
        entry_scope: preset.scope || entryScope,
        category: preset.category,
        title: preset.title,
        amount: preset.amount,
        notes: 'Quick 1-tap entry',
      });
      await loadDashboard(selectedProfileId, selectedMonth);
      showToast(`Added ${preset.title} (${formatINR(preset.amount)})`);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleToggleEntryScope(item) {
    const nextScope = item.entry_scope === 'one_time' ? 'daily' : 'one_time';
    try {
      await api.updateEntry(item.id, { entry_scope: nextScope });
      await loadDashboard(selectedProfileId, selectedMonth);
      showToast(
        `Updated "${item.title}" to ${nextScope === 'one_time' ? 'One-Time' : 'Daily Repeating'}`
      );
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDeleteEntry(entryId) {
    await api.deleteEntry(entryId);
    await loadDashboard(selectedProfileId, selectedMonth);
    showToast('Entry removed');
  }

  async function handleAddFixed(e) {
    e.preventDefault();
    if (!selectedProfileId) return;
    try {
      await api.addFixedExpense(selectedProfileId, {
        title: fixedTitle,
        category: fixedCat,
        monthly_amount: Number(fixedAmt),
        due_day: Number(fixedDueDay),
      });
      setFixedTitle('');
      setFixedAmt('');
      setShowAddFixed(false);
      await loadDashboard(selectedProfileId, selectedMonth);
      showToast('Fixed monthly bill added');
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleSaveEditFixed(id) {
    try {
      await api.updateFixedExpense(id, {
        title: editFixedTitle,
        monthly_amount: Number(editFixedAmt),
      });
      setEditingFixedId(null);
      await loadDashboard(selectedProfileId, selectedMonth);
      showToast('Fixed bill updated');
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleToggleFixed(item) {
    await api.updateFixedExpense(item.id, { is_active: item.is_active ? 0 : 1 });
    await loadDashboard(selectedProfileId, selectedMonth);
  }

  async function handleDeleteFixed(id) {
    await api.deleteFixedExpense(id);
    await loadDashboard(selectedProfileId, selectedMonth);
    showToast('Fixed bill removed');
  }

  async function handleSaveProfile(payload, existingId) {
    if (existingId) {
      await api.updateProfile(existingId, payload);
      const profRes = await api.getProfiles();
      setProfiles(profRes.profiles);
      await loadDashboard(existingId, selectedMonth);
      showToast('Profile updated');
    } else {
      const res = await api.createProfile(payload);
      const profRes = await api.getProfiles();
      setProfiles(profRes.profiles);
      setSelectedProfileId(res.profile.id);
      showToast(`Created profile "${res.profile.name}"`);
    }
  }

  async function handleSaveAISettings(payload) {
    await api.saveAISettings(payload);
    if (selectedProfileId) {
      await loadDashboard(selectedProfileId, selectedMonth);
    }
    showToast('OpenAI settings saved');
  }

  async function handleExportCsv() {
    if (!selectedProfileId) return;
    try {
      await api.downloadCsv(selectedProfileId, selectedMonth);
    } catch (err) {
      alert(err.message);
    }
  }

  function handleFixAlertWithAI(alertItem) {
    setActiveTab('ai');
    setAutoFixRequest({
      id: alertItem.id,
      title: alertItem.title,
      message: alertItem.message,
      nonce: Date.now(),
    });
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        <div className="text-center space-y-2">
          <IndianRupee className="w-8 h-8 text-emerald-400 mx-auto animate-pulse" />
          <p className="text-sm text-slate-400">Checking session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={handleAuthenticated}
        language={language}
        onLanguageChange={setLanguage}
        t={t}
      />
    );
  }

  const summary = dashboard?.summary;
  const entries = dashboard?.entries || [];
  const chatHistory = dashboard?.chatHistory || [];
  const aiConfig = dashboard?.aiConfig;
  const isSalaried = summary?.profile?.income_mode === 'salaried';
  const filteredEntries = entries.filter((e) =>
    ledgerFilter === 'all' ? true : e.entry_type === ledgerFilter
  );
  const categoriesForCurrentType =
    entryType === 'expense'
      ? meta?.categories?.expense || []
      : meta?.categories?.income || [];

  const isFreshEmptyAccount =
    summary &&
    entries.length === 0 &&
    summary.fixedExpenses.length === 0 &&
    summary.income.monthlySalary === 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-16">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-slate-950 font-black shadow-lg shadow-emerald-500/20">
              ₹
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-white leading-tight">
                  BachatBrain AI
                </h1>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {user.name} · {user.phone}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{t.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user.role === 'admin' && (
              <div className="inline-flex bg-slate-900 border border-slate-700 rounded-xl p-0.5">
                <button
                  onClick={() => setWorkspaceMode('admin')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    workspaceMode === 'admin'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Admin Panel
                </button>
                <button
                  onClick={() => setWorkspaceMode('tracker')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    workspaceMode === 'tracker'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  My Tracker
                </button>
              </div>
            )}

            <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-1.5">
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="bg-transparent text-xs text-white font-medium outline-none cursor-pointer"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs sm:text-sm text-white focus:border-emerald-500 outline-none"
            />

            {workspaceMode === 'tracker' && summary && (
              <>
                {profiles.length > 1 && (
                  <select
                    value={selectedProfileId || ''}
                    onChange={(e) => setSelectedProfileId(Number(e.target.value))}
                    className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white font-medium outline-none"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  onClick={() => {
                    setEditingProfile(summary.profile);
                    setProfileModalOpen(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.editProfile}</span>
                </button>

                <button
                  onClick={() => {
                    setEditingProfile(null);
                    setProfileModalOpen(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500/60 text-xs text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.newProfile}</span>
                </button>

                <button
                  onClick={handleExportCsv}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.csv}</span>
                </button>
              </>
            )}

            {user.role === 'admin' ? (
              <button
                onClick={() => setAiModalOpen(true)}
                className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  aiConfig?.isConfigured
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{aiConfig?.isConfigured ? t.openAiReady : t.setAiKey}</span>
              </button>
            ) : (
              <span
                className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 ${
                  aiConfig?.isConfigured
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiConfig?.isConfigured ? t.openAiReady : 'Smart Rules'}</span>
              </span>
            )}

            <button
              onClick={() => setDeleteAccountOpen(true)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-rose-500/60 text-xs text-slate-300 hover:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
              title="Delete my account"
            >
              <UserX className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Delete Account</span>
            </button>

            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-rose-500/60 text-xs text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
              title="Log out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {workspaceMode === 'admin' && user.role === 'admin' ? (
          <AdminPanel
            month={selectedMonth}
            currentUserId={user.id}
            onOpenAISettings={() => setAiModalOpen(true)}
          />
        ) : loadingDash || !summary ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Loading your personal dashboard...
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                Active Account:{' '}
                <strong className="text-white">{summary.profile.name}</strong> (
                {summary.profile.role_label}) ·{' '}
                {isSalaried
                  ? `Salary: ${formatINR(summary.income.monthlySalary)}/mo`
                  : `Target: ${formatINR(summary.profile.daily_income_target)}/day`}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 p-1 rounded-xl">
                <button
                  onClick={() => setActiveTab('overview')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'overview'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  {t.tabOverview}
                </button>
                <button
                  onClick={() => setActiveTab('ledger')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'ledger'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  {t.tabLedger}
                </button>
                <button
                  onClick={() => setActiveTab('ai')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'ai'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-emerald-300 hover:bg-emerald-500/10'
                  }`}
                >
                  <Brain className="w-3.5 h-3.5" />
                  {t.tabAi}
                </button>
              </div>
            </div>

            {/* Clean Fresh-Start Onboarding Banner */}
            {isFreshEmptyAccount && (
              <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-emerald-300">
                    Clean Slate Ready! Enter Your Own Income, Fixed Bills & Daily Spend
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    1) Click <strong>Edit Profile</strong> to set your monthly salary or daily target & savings goal · 2) Add your fixed monthly bills · 3) Choose <strong>Daily Repeating</strong> vs <strong>One-Time</strong> when logging below.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setEditingProfile(summary.profile);
                    setProfileModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs shrink-0 cursor-pointer"
                >
                  Set My Salary & Goal
                </button>
              </div>
            )}

            {/* Real-Time Overspend Alerts */}
            {summary.alerts.length > 0 && (
              <section className="space-y-2">
                {summary.alerts.map((alert) => {
                  const style =
                    alert.severity === 'critical'
                      ? 'bg-rose-950/70 border-rose-500/50 text-rose-100'
                      : alert.severity === 'warning'
                        ? 'bg-amber-950/60 border-amber-500/40 text-amber-100'
                        : alert.severity === 'success'
                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-100'
                          : 'bg-sky-950/60 border-sky-500/40 text-sky-100';

                  return (
                    <div
                      key={alert.id}
                      className={`border rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${style}`}
                    >
                      <div className="flex items-start gap-2.5">
                        {alert.severity === 'success' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle
                            className={`w-5 h-5 shrink-0 mt-0.5 ${
                              alert.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                            }`}
                          />
                        )}
                        <div>
                          <div className="text-sm font-semibold">{alert.title}</div>
                          <div className="text-xs opacity-90 mt-0.5">{alert.message}</div>
                        </div>
                      </div>

                      {alert.severity !== 'success' && (
                        <button
                          onClick={() => handleFixAlertWithAI(alert)}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-center cursor-pointer transition"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {t.howToFix}
                        </button>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            {/* 4 Key Metric Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{isSalaried ? t.kpiMonthlyIncome : t.kpiGigIncome}</span>
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold text-white mt-2">
                  {formatINR(summary.projections.projectedMonthlyIncome)}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {isSalaried
                    ? `Salary ${formatINR(summary.income.monthlySalary)} · Extra ${formatINR(summary.income.loggedMonthlyIncome)}`
                    : summary.income.workedDaysCount > 0
                      ? `MTD ${formatINR(summary.income.actualMonthlyIncome)} · Avg ${formatINR(summary.income.avgDailyEarned)}/day (Low ${formatINR(summary.income.lowDayEarned)} – High ${formatINR(summary.income.highDayEarned)})`
                      : `Log daily earnings to project monthly income`}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{t.kpiProjectedOutflow}</span>
                  <TrendingDown className="w-4 h-4 text-rose-400" />
                </div>
                <div className="text-2xl font-bold text-rose-300 mt-2">
                  {formatINR(summary.projections.projectedMonthlyOutflow)}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Fixed {formatINR(summary.expenses.totalFixedMonthly)} + Daily{' '}
                  {formatINR(summary.projections.projectedMonthlyHabitExpenses)} + One-Time{' '}
                  {formatINR(summary.expenses.loggedOneTimeExpenses)}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{t.kpiMonthEndBalance}</span>
                  <Target className="w-4 h-4 text-sky-400" />
                </div>
                <div
                  className={`text-2xl font-bold mt-2 ${
                    summary.projections.projectedMonthlySurplus >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {summary.projections.projectedMonthlySurplus >= 0 ? '+' : ''}
                  {formatINR(summary.projections.projectedMonthlySurplus)}
                </div>
                <div className="mt-2">
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>
                      {t.savingsGoal}: {formatINR(summary.profile.savings_goal_monthly)}
                    </span>
                    <span>{summary.projections.savingsGoalProgressPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        summary.projections.projectedMonthlySurplus >= 0
                          ? 'bg-emerald-400'
                          : 'bg-rose-500'
                      }`}
                      style={{ width: `${summary.projections.savingsGoalProgressPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{isSalaried ? t.kpiSafeDailyLimit : t.kpiGigBreakEven}</span>
                  <Wallet className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl font-bold text-amber-300 mt-2">
                  {isSalaried
                    ? `${formatINR(summary.dailyTargets.safeDailyVariableLimit)}/day`
                    : `${formatINR(summary.dailyTargets.gigDailyBreakEven)}/day`}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {isSalaried ? (
                    <>
                      Spent today:{' '}
                      <strong className="text-white">
                        {formatINR(summary.expenses.todayVariableSpend)}
                      </strong>{' '}
                      · Fixed share {formatINR(summary.expenses.dailyFixedBurn)}/day
                    </>
                  ) : (
                    <>
                      Today earned{' '}
                      <strong className="text-emerald-300">
                        {formatINR(summary.income.todayIncomeLogged)}
                      </strong>{' '}
                      vs spend {formatINR(summary.expenses.todayVariableSpend)}
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-6">
                  {/* Quick Daily Logger */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-semibold text-white text-base">{t.logTitle}</h2>
                      <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setEntryType('expense');
                            setEntryScope('daily');
                            setEntryCategory('tiffin');
                            setEntryTitle('Morning Tiffin');
                            setEntryAmount('40');
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                            entryType === 'expense'
                              ? 'bg-rose-500 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <ArrowDownRight className="w-3.5 h-3.5" />
                          {t.expenseBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEntryType('income');
                            setEntryScope('daily');
                            setEntryCategory('delivery_earnings');
                            setEntryTitle('Swiggy Daily Payout');
                            setEntryAmount('700');
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                            entryType === 'income'
                              ? 'bg-emerald-500 text-slate-950 font-semibold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          {t.incomeBtn}
                        </button>
                      </div>
                    </div>

                    {/* Frequency Toggle: Daily Repeating vs One-Time */}
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-[11px] text-slate-300">
                        <strong>Entry Frequency:</strong>{' '}
                        {entryScope === 'one_time'
                          ? 'Counted ONLY ONCE this month (e.g. shopping, repair, bulk groceries, bonus).'
                          : 'Daily repeating habit (used to estimate daily average across month).'}
                      </div>
                      <div className="inline-flex bg-slate-900 border border-slate-700 rounded-lg p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEntryScope('daily')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                            entryScope === 'daily'
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Repeat className="w-3 h-3" />
                          Daily Habit
                        </button>
                        <button
                          type="button"
                          onClick={() => setEntryScope('one_time')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            entryScope === 'one_time'
                              ? 'bg-purple-400 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          One-Time Only
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-400 mb-2">
                        {t.quickTapNote} ({entryDate})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(entryType === 'expense'
                          ? QUICK_EXPENSE_PRESETS
                          : QUICK_INCOME_PRESETS
                        ).map((preset) => (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => handleQuickTapLog(entryType, preset)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              handleSelectPreset(entryType, preset);
                            }}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                              preset.scope === 'one_time'
                                ? 'bg-purple-950/40 border-purple-500/40 hover:border-purple-400 text-purple-200'
                                : entryType === 'expense'
                                  ? 'bg-slate-950 border-slate-700 hover:border-rose-500/60 text-slate-200'
                                  : 'bg-slate-950 border-slate-700 hover:border-emerald-500/60 text-emerald-200'
                            }`}
                          >
                            + {t.presets[preset.key] || preset.title} ({formatINR(preset.amount)})
                            {preset.scope === 'one_time' ? ' · 1x' : ''}
                          </button>
                        ))}
                      </div>
                    </div>

                    <form
                      onSubmit={handleAddEntry}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-800"
                    >
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-slate-400 mb-1">{t.date}</label>
                        <input
                          type="date"
                          required
                          value={entryDate}
                          onChange={(e) => setEntryDate(e.target.value)}
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          {t.category}
                        </label>
                        <select
                          value={entryCategory}
                          onChange={(e) => setEntryCategory(e.target.value)}
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white"
                        >
                          {categoriesForCurrentType.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-slate-400 mb-1">{t.title}</label>
                        <input
                          type="text"
                          required
                          value={entryTitle}
                          onChange={(e) => setEntryTitle(e.target.value)}
                          placeholder="Description"
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          {t.amount}
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={entryAmount}
                          onChange={(e) => setEntryAmount(e.target.value)}
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-9">
                        <input
                          type="text"
                          value={entryNotes}
                          onChange={(e) => setEntryNotes(e.target.value)}
                          placeholder={t.notePlaceholder}
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <button
                          type="submit"
                          disabled={submittingEntry}
                          className={`w-full h-full py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                            entryType === 'income'
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                              : 'bg-rose-500 hover:bg-rose-400 text-white'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t.addEntry}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Daily Income vs Outflow Chart */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <h2 className="font-semibold text-white text-base mb-3">
                      {t.cashflowTrend} ({summary.month})
                    </h2>
                    <DailyCashflowChart
                      ledger={summary.dailyLedger}
                      elapsedDays={summary.elapsedDays}
                    />
                  </div>

                  {/* Outflow Breakdown */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                    <h2 className="font-semibold text-white text-base mb-3">
                      {t.whereMoneyGoes}
                    </h2>
                    <OutflowBreakdownCard summary={summary} />
                  </div>
                </div>

                {/* Right 5 cols */}
                <div className="lg:col-span-5 space-y-6">
                  {/* Fixed Monthly Deductions */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-semibold text-white text-base">
                          {t.fixedCommitments}
                        </h2>
                        <p className="text-xs text-slate-400">
                          Total {formatINR(summary.expenses.totalFixedMonthly)}/mo (
                          {formatINR(summary.expenses.dailyFixedBurn)}/day burn)
                        </p>
                      </div>
                      <button
                        onClick={() => setShowAddFixed((v) => !v)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {t.addBill}
                      </button>
                    </div>

                    {showAddFixed && (
                      <form
                        onSubmit={handleAddFixed}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            placeholder="e.g. House Rent / Loan"
                            value={fixedTitle}
                            onChange={(e) => setFixedTitle(e.target.value)}
                            className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                          />
                          <select
                            value={fixedCat}
                            onChange={(e) => setFixedCat(e.target.value)}
                            className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                          >
                            {(meta?.categories?.fixed || []).map((c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min="1"
                            required
                            placeholder="Monthly ₹"
                            value={fixedAmt}
                            onChange={(e) => setFixedAmt(e.target.value)}
                            className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="number"
                            min="1"
                            max="28"
                            placeholder="Due day (1-28)"
                            value={fixedDueDay}
                            onChange={(e) => setFixedDueDay(e.target.value)}
                            className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <button
                          type="submit"
                          className="w-full py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
                        >
                          {t.saveBill}
                        </button>
                      </form>
                    )}

                    {summary.fixedExpenses.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center text-xs text-slate-400">
                        No fixed monthly bills added yet. Click <strong>{t.addBill}</strong> above to add Rent, Scooty, Loan EMI, or Mobile bills.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {summary.fixedExpenses.map((item) =>
                          editingFixedId === item.id ? (
                            <div
                              key={item.id}
                              className="p-3 rounded-xl border border-emerald-500/40 bg-slate-950 space-y-2"
                            >
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={editFixedTitle}
                                  onChange={(e) => setEditFixedTitle(e.target.value)}
                                  className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                                />
                                <input
                                  type="number"
                                  min="1"
                                  value={editFixedAmt}
                                  onChange={(e) => setEditFixedAmt(e.target.value)}
                                  className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                                />
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingFixedId(null)}
                                  className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditFixed(item.id)}
                                  className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              key={item.id}
                              className={`flex items-center justify-between gap-2 p-3 rounded-xl border ${
                                item.is_active
                                  ? 'bg-slate-950/70 border-slate-800'
                                  : 'bg-slate-950/30 border-slate-800/50 opacity-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Due day {item.due_day} ·{' '}
                                  {formatINR(item.monthly_amount / summary.daysInMonth)}/day
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-sm font-semibold text-amber-300">
                                  {formatINR(item.monthly_amount)}
                                </span>
                                <button
                                  onClick={() => {
                                    setEditingFixedId(item.id);
                                    setEditFixedTitle(item.title);
                                    setEditFixedAmt(String(item.monthly_amount));
                                  }}
                                  title="Edit bill"
                                  className="text-slate-400 hover:text-sky-300 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleToggleFixed(item)}
                                  title={item.is_active ? 'Pause bill' : 'Activate bill'}
                                  className="text-slate-400 hover:text-emerald-300 cursor-pointer"
                                >
                                  {item.is_active ? (
                                    <PauseCircle className="w-4 h-4" />
                                  ) : (
                                    <PlayCircle className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  onClick={() => handleDeleteFixed(item.id)}
                                  title="Delete bill"
                                  className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>

                  {/* Instant Automatic Savings Playbook */}
                  <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Brain className="w-5 h-5 text-emerald-400" />
                        <h2 className="font-semibold text-white text-base">{t.autoTipsTitle}</h2>
                      </div>
                      <button
                        onClick={() => setActiveTab('ai')}
                        className="text-xs font-semibold text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t.openFullAi}
                      </button>
                    </div>

                    {summary.ruleBasedSuggestions.length === 0 ? (
                      <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                        Log your monthly salary/daily income, fixed bills, and daily spending to unlock automatic cost-cutting suggestions and OpenAI Brain advice.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {summary.ruleBasedSuggestions.slice(0, 4).map((sug) => (
                          <div
                            key={sug.id}
                            className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-xs font-semibold text-white">{sug.title}</div>
                              <span className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded shrink-0">
                                {sug.impactLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              {sug.reason}
                            </p>
                            <p className="text-[11px] text-emerald-200/90">
                              <strong>Move:</strong> {sug.actionStep}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: DAILY LEDGER */}
            {activeTab === 'ledger' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <h2 className="font-semibold text-white text-base mb-3">
                    {t.dayByDayTitle} ({summary.month})
                  </h2>
                  <div className="overflow-x-auto max-h-[540px]">
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-400 border-b border-slate-800 sticky top-0 bg-slate-900">
                        <tr>
                          <th className="py-2 pr-2">Date</th>
                          <th className="py-2 px-2">Income</th>
                          <th className="py-2 px-2">Spend</th>
                          <th className="py-2 px-2">Fixed Share</th>
                          <th className="py-2 pl-2 text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {summary.dailyLedger
                          .filter((d) => d.day <= summary.elapsedDays || d.entryCount > 0)
                          .slice()
                          .reverse()
                          .map((day) => (
                            <tr key={day.date} className="hover:bg-slate-800/30">
                              <td className="py-2.5 pr-2 font-medium text-slate-200">
                                {day.date}
                              </td>
                              <td className="py-2.5 px-2 text-emerald-300">
                                {formatINR(day.effectiveIncome)}
                              </td>
                              <td className="py-2.5 px-2 text-rose-300">
                                {formatINR(day.variableExpense)}
                              </td>
                              <td className="py-2.5 px-2 text-slate-400">
                                {formatINR(day.fixedShare)}
                              </td>
                              <td className="py-2.5 pl-2 text-right">
                                <span
                                  className={`px-2 py-0.5 rounded-full font-semibold ${
                                    day.net < 0
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'bg-emerald-500/20 text-emerald-300'
                                  }`}
                                >
                                  {day.net >= 0 ? '+' : ''}
                                  {formatINR(day.net)}
                                </span>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="font-semibold text-white text-base">
                        {t.loggedEntries} ({filteredEntries.length})
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Click the Daily / One-Time badge on any row to switch how it projects.
                      </p>
                    </div>
                    <div className="flex gap-1 bg-slate-950 border border-slate-800 p-1 rounded-lg text-xs">
                      {['all', 'expense', 'income'].map((f) => (
                        <button
                          key={f}
                          onClick={() => setLedgerFilter(f)}
                          className={`px-2.5 py-1 rounded capitalize cursor-pointer ${
                            ledgerFilter === f ? 'bg-slate-800 text-white' : 'text-slate-400'
                          }`}
                        >
                          {f === 'all'
                            ? t.filterAll
                            : f === 'expense'
                              ? t.filterExpense
                              : t.filterIncome}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                    {filteredEntries.length === 0 ? (
                      <div className="text-center py-12 text-xs text-slate-400">
                        No entries logged yet. Add your first income or expense from Overview!
                      </div>
                    ) : (
                      filteredEntries.map((item) => {
                        const isOneTime = item.entry_scope === 'one_time';
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    item.entry_type === 'income'
                                      ? 'bg-emerald-400'
                                      : 'bg-rose-400'
                                  }`}
                                />
                                <span className="text-sm font-medium text-white truncate">
                                  {item.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleEntryScope(item)}
                                  title="Click to switch between Daily Repeating and One-Time Only"
                                  className={`text-[10px] px-2 py-0.5 rounded-full border font-medium cursor-pointer ${
                                    isOneTime
                                      ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                                      : 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                                  }`}
                                >
                                  {isOneTime ? 'One-Time' : 'Daily Repeating'}
                                </button>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {item.entry_date} · {item.category}
                                {item.notes ? ` · ${item.notes}` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span
                                className={`text-sm font-semibold ${
                                  item.entry_type === 'income'
                                    ? 'text-emerald-300'
                                    : 'text-rose-300'
                                }`}
                              >
                                {item.entry_type === 'income' ? '+' : '-'}
                                {formatINR(item.amount)}
                              </span>
                              <button
                                onClick={() => handleDeleteEntry(item.id)}
                                className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: AI SAVINGS BRAIN */}
            {activeTab === 'ai' && (
              <AISavingsBrain
                summary={summary}
                chatHistory={chatHistory}
                aiConfig={aiConfig}
                language={language}
                t={t}
                autoFixRequest={autoFixRequest}
                onChatUpdated={(newHistory) =>
                  setDashboard((prev) => ({ ...prev, chatHistory: newHistory }))
                }
              />
            )}
          </>
        )}
      </main>

      {/* Modals */}
      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
        initialProfile={editingProfile}
      />

      {user.role === 'admin' && (
        <AISettingsModal
          isOpen={aiModalOpen}
          onClose={() => setAiModalOpen(false)}
          aiConfig={aiConfig}
          onSave={handleSaveAISettings}
        />
      )}

      <DeleteAccountModal
        isOpen={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        user={user}
        onConfirmDelete={handleDeleteOwnAccount}
      />

      <footer className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 text-center text-[11px] text-slate-500">
        BachatBrain AI · Owned & Built by{' '}
        <a
          href="https://digitalmasw.com"
          target="_blank"
          rel="noreferrer"
          className="text-emerald-400 hover:underline font-medium"
        >
          Team DigitalMasW
        </a>{' '}
        (digitalmasw.com)
      </footer>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-500 text-slate-950 font-semibold text-xs px-4 py-2.5 rounded-xl shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
