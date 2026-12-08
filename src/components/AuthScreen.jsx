import React, { useState } from 'react';
import { Globe, Lock, Phone, Shield, User, UserPlus } from 'lucide-react';
import { api } from '../api.js';
import { LANGUAGES } from '../i18n.js';

export function AuthScreen({ onAuthenticated, language, onLanguageChange, t }) {
  const [tab, setTab] = useState('login'); // 'login' | 'register' | 'admin'
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleLabel, setRoleLabel] = useState('Salaried Job Holder');
  const [incomeMode, setIncomeMode] = useState('salaried');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [dailyTarget, setDailyTarget] = useState('');
  const [savingsGoal, setSavingsGoal] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let res;
      if (tab === 'register') {
        res = await api.register({
          name,
          phone,
          email,
          password,
          role_label: roleLabel,
          income_mode: incomeMode,
          monthly_salary: incomeMode === 'salaried' ? Number(monthlySalary || 0) : 0,
          daily_income_target: incomeMode === 'daily_gig' ? Number(dailyTarget || 0) : 0,
          savings_goal_monthly: Number(savingsGoal || 0),
        });
      } else {
        res = await api.login({
          phone,
          password,
          portal: tab === 'admin' ? 'admin' : 'user',
        });
      }
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-slate-950 font-black shadow-lg shadow-emerald-500/20">
            ₹
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">BachatBrain AI</h1>
            <p className="text-[11px] text-slate-400">{t.subtitle}</p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5">
          <Globe className="w-3.5 h-3.5 text-emerald-400" />
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="bg-transparent text-xs text-white font-medium outline-none cursor-pointer"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                {lang.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Feature Pitch */}
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            Personal Income, Expense Control & AI Savings Brain
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold text-white leading-tight">
            {language === 'hi'
              ? 'अपनी रोज़ की कमाई और खर्च को कंट्रोल करें और बचत बढ़ाएं'
              : 'Track Every Rupee Daily. Stop Overspending. Build Real Savings.'}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            {language === 'hi'
              ? 'चाहे आपकी मासिक सैलरी हो या रोज़ की डिलीवरी/दिहाड़ी कमाई — अपना निजी अकाउंट बनाएं, खुद की एंट्री करें और OpenAI बचत सलाह पाएं।'
              : 'Whether you earn a monthly salary or variable daily gig payouts, register with your name and mobile number to privately manage your own income, rent, loans, daily food spend, alerts, and AI savings advice.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
              <div className="font-semibold text-emerald-300">Private Personal Accounts</div>
              <p className="text-slate-400 mt-1">
                Every user logs in separately with their mobile number and sees only their own entries and calculations.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
              <div className="font-semibold text-amber-300">Instant Overspend Alerts + AI</div>
              <p className="text-slate-400 mt-1">
                Get automatic alerts when outflow exceeds income plus OpenAI cost-cutting suggestions in your language.
              </p>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl">
          <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 mb-5">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'login' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              User Login
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'register'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'admin'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Admin Login
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {tab === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Amit Sharma"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Work / Role</label>
                    <input
                      type="text"
                      value={roleLabel}
                      onChange={(e) => setRoleLabel(e.target.value)}
                      placeholder="Job Holder / Swiggy Partner"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {tab === 'admin' ? 'Admin Mobile Number *' : 'Mobile Number *'}
                  </span>
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Password / PIN *
                  </span>
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>
            </div>

            {tab === 'register' && (
              <>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Your Income Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIncomeMode('salaried')}
                      className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                        incomeMode === 'salaried'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <div className="font-semibold">Fixed Monthly Salary</div>
                      <div className="opacity-75 mt-0.5">Monthly job income</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncomeMode('daily_gig')}
                      className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                        incomeMode === 'daily_gig'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <div className="font-semibold">Daily / Gig Income</div>
                      <div className="opacity-75 mt-0.5">Delivery / daily earnings</div>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {incomeMode === 'salaried' ? (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Monthly Salary (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={monthlySalary}
                        onChange={(e) => setMonthlySalary(e.target.value)}
                        placeholder="e.g. 20000"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Daily Earning Target (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={dailyTarget}
                        onChange={(e) => setDailyTarget(e.target.value)}
                        placeholder="e.g. 800"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Monthly Savings Goal (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={savingsGoal}
                      onChange={(e) => setSavingsGoal(e.target.value)}
                      placeholder="e.g. 2000"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:border-emerald-500 outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer disabled:opacity-60 ${
                tab === 'admin'
                  ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {loading
                ? 'Please wait...'
                : tab === 'register'
                  ? 'Create My Account & Start Fresh'
                  : tab === 'admin'
                    ? 'Sign In to Admin Panel'
                    : 'Sign In to My Tracker'}
            </button>
          </form>
        </div>
      </div>

      <div className="max-w-5xl w-full mx-auto text-center text-[11px] text-slate-500">
        All user profiles and transactions start clean with zero dummy data · Powered by{' '}
        <a
          href="https://digitalmasw.com"
          target="_blank"
          rel="noreferrer"
          className="text-emerald-400 hover:underline font-medium"
        >
          Team DigitalMasW
        </a>
      </div>
    </div>
  );
}
