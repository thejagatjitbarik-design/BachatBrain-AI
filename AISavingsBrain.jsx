import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Loader2,
  Send,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, formatINR } from '../api.js';
import { FormattedMarkdown } from './FormattedMarkdown.jsx';

export function AISavingsBrain({
  summary,
  chatHistory,
  aiConfig,
  onChatUpdated,
  language = 'en_hi',
  t,
  autoFixRequest = null,
}) {
  const [plan, setPlan] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [planError, setPlanError] = useState('');
  const [activeAlertContext, setActiveAlertContext] = useState('');

  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const rootRef = useRef(null);
  const lastHandledNonceRef = useRef(null);

  // What-if simulator state
  const [homeCookDaysPerWeek, setHomeCookDaysPerWeek] = useState(5);
  const [fixedReduction, setFixedReduction] = useState(
    summary.expenses.totalFixedMonthly > 0 ? Math.min(2500, summary.expenses.totalFixedMonthly) : 0
  );
  const [extraDailyIncome, setExtraDailyIncome] = useState(
    summary.profile.income_mode === 'daily_gig' ? 150 : 0
  );

  const starterQuestions = useMemo(() => {
    const prompts = [
      `Give me a clear action plan to save money based on my current ${formatINR(summary.projections.projectedMonthlyIncome)} projected income and ${formatINR(summary.projections.projectedMonthlyOutflow)} outflow.`,
    ];

    if (summary.profile.income_mode === 'daily_gig') {
      prompts.push(
        `My daily earnings vary between high and low days (avg ${formatINR(summary.income.avgDailyEarned)}/day). How do I balance slow days and build savings?`
      );
    }

    if (summary.expenses.loggedOneTimeExpenses > 0) {
      prompts.push(
        `I have ${formatINR(summary.expenses.loggedOneTimeExpenses)} in one-time expenses this month. How should I recover this and avoid overspending?`
      );
    }

    if (summary.foodAnalysis.avgDailyOutsideFood > 60) {
      prompts.push(
        `How much can I save per month if I shift outside meals (~${formatINR(summary.foodAnalysis.avgDailyOutsideFood)}/day) to home cooking?`
      );
    } else if (summary.expenses.totalFixedMonthly > 0) {
      prompts.push(
        `How can I reduce my ${formatINR(summary.expenses.totalFixedMonthly)}/month fixed commitments?`
      );
    }

    return prompts.slice(0, 4);
  }, [summary]);

  const handleAnalyze = useCallback(async () => {
    setAnalyzing(true);
    setPlanError('');
    try {
      const res = await api.analyzeWithAI(summary.profile.id, summary.month, language);
      setPlan(res.plan);
    } catch (err) {
      setPlanError(err.message);
    } finally {
      setAnalyzing(false);
    }
  }, [summary.profile.id, summary.month, language]);

  const handleAsk = useCallback(
    async (textToSend) => {
      const clean = (textToSend ?? '').trim();
      if (!clean || sending) return;
      setSending(true);
      setQuestion('');
      try {
        const res = await api.sendAIChat(summary.profile.id, clean, summary.month, language);
        onChatUpdated(res.chatHistory);
      } catch (err) {
        alert(err.message);
      } finally {
        setSending(false);
      }
    },
    [summary.profile.id, summary.month, language, sending, onChatUpdated]
  );

  // Trigger automatically whenever user clicks "How to Fix (AI Brain)" on an alert banner!
  useEffect(() => {
    if (!autoFixRequest?.nonce || autoFixRequest.nonce === lastHandledNonceRef.current) {
      return;
    }
    lastHandledNonceRef.current = autoFixRequest.nonce;
    setActiveAlertContext(autoFixRequest.title || 'Overspend Alert');
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    handleAnalyze();
  }, [autoFixRequest, handleAnalyze]);

  async function handleClearChat() {
    await api.clearAIChat(summary.profile.id);
    onChatUpdated([]);
  }

  // What-If Live Simulation Math
  const currentFoodDaily = Math.max(0, summary.foodAnalysis.avgDailyOutsideFood || 150);
  const homeCookSavingsPerCookDay = Math.max(0, currentFoodDaily - 80);
  const simFoodMonthlySaved = Math.round(homeCookDaysPerWeek * 4.3 * homeCookSavingsPerCookDay);
  const simExtraIncomeMonthly = Math.round(extraDailyIncome * 26);
  const simulatedMonthlySurplus =
    summary.projections.projectedMonthlySurplus +
    simFoodMonthlySaved +
    fixedReduction +
    simExtraIncomeMonthly;

  return (
    <div ref={rootRef} className="space-y-6 scroll-mt-24">
      {/* Top Banner + Analyze Button */}
      <div className="bg-gradient-to-br from-emerald-950/60 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-2xl p-6">
        {activeAlertContext && (
          <div className="mb-4 px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between gap-2">
            <span>
              <strong>Fixing Alert:</strong> {activeAlertContext}
            </span>
            <button
              onClick={() => setActiveAlertContext('')}
              className="text-amber-300 hover:text-white underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
              <Brain className="w-4 h-4" />
              OpenAI Financial Brain ·{' '}
              {aiConfig?.isConfigured ? `Model: ${aiConfig.model}` : 'Smart Rules Mode'}
            </div>
            <h2 className="text-xl font-bold text-white mt-1">
              {t?.aiBrainTitle || 'Smart Expense Control & Automatic Savings Advisor'}
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Analyzes {summary.profile.name}&apos;s live income, fixed bills, daily habits, and one-time spends to build an actionable savings plan.
            </p>
          </div>
          <button
            onClick={handleAnalyze}
            disabled={analyzing}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t?.aiThinking || 'Thinking with AI Brain...'}
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {t?.aiGenerateBtn || 'Generate AI Savings Plan'}
              </>
            )}
          </button>
        </div>

        {planError && <div className="mt-3 text-sm text-rose-400">{planError}</div>}

        {plan && (
          <div className="mt-6 space-y-4 border-t border-slate-800 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase mr-2 ${
                    plan.urgency === 'critical'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : plan.urgency === 'moderate'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {plan.source === 'openai' ? 'OpenAI Live Analysis' : 'Built-In Smart Analysis'}
                </span>
                <span className="text-base font-semibold text-white">{plan.headline}</span>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm font-bold">
                Potential Impact: +{formatINR(plan.monthlyPotentialSavings)}/month
              </div>
            </div>

            {plan.fallbackReason && (
              <div className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
                {plan.fallbackReason}
              </div>
            )}

            {plan.dailyActionTarget && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-200">
                <span className="font-semibold text-emerald-400">Daily Target: </span>
                {plan.dailyActionTarget}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {plan.recommendations.map((rec, idx) => (
                <div
                  key={idx}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-white text-sm">{rec.title}</h4>
                    <span className="text-xs font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md shrink-0">
                      +{formatINR(rec.monthlySavings)}/mo
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {rec.category} · Difficulty: {rec.difficulty}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{rec.explanation}</p>
                  <div className="text-xs text-emerald-200/90 bg-emerald-950/40 border border-emerald-500/20 rounded-lg p-2.5">
                    <strong>Action:</strong> {rec.actionSteps}
                  </div>
                </div>
              ))}
            </div>

            {plan.sevenDayChallenge?.length > 0 && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-2">
                  7-Day Turnaround Challenge
                </div>
                <ul className="space-y-1.5">
                  {plan.sevenDayChallenge.map((step, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-slate-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interactive Simulator + Chat Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* What-If Simulator */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-sky-400" />
            <h3 className="font-semibold text-white text-base">
              {t?.simulatorTitle || 'What-If Savings Simulator'}
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Move the sliders to test how small changes transform your month-end balance:
          </p>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Cook at home (days/week)</span>
                <span className="font-semibold text-emerald-300">
                  {homeCookDaysPerWeek} days/wk (saves ~{formatINR(simFoodMonthlySaved)}/mo)
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="7"
                value={homeCookDaysPerWeek}
                onChange={(e) => setHomeCookDaysPerWeek(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Reduce Fixed / One-Time Bills</span>
                <span className="font-semibold text-emerald-300">
                  -{formatINR(fixedReduction)}/mo
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="9000"
                step="500"
                value={fixedReduction}
                onChange={(e) => setFixedReduction(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Extra Daily / Peak-Hour Earnings</span>
                <span className="font-semibold text-sky-300">
                  +{formatINR(extraDailyIncome)}/day (+{formatINR(simExtraIncomeMonthly)}/mo)
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="500"
                step="50"
                value={extraDailyIncome}
                onChange={(e) => setExtraDailyIncome(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[11px] text-slate-400">Current Projected Balance</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  summary.projections.projectedMonthlySurplus >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {formatINR(summary.projections.projectedMonthlySurplus)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30">
              <div className="text-[11px] text-slate-400">Simulated Month-End</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  simulatedMonthlySurplus >= 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {simulatedMonthlySurplus >= 0 ? '+' : ''}
                {formatINR(simulatedMonthlySurplus)}
              </div>
            </div>
          </div>
        </div>

        {/* Ask the AI Brain Chat */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col h-[500px]">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-emerald-400" />
              <h3 className="font-semibold text-white text-base">
                {t?.askAiTitle || 'Ask BachatBrain AI'}
              </h3>
            </div>
            {chatHistory.length > 0 && (
              <button
                onClick={handleClearChat}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {starterQuestions.map((q) => (
              <button
                key={q}
                onClick={() => handleAsk(q)}
                disabled={sending}
                className="text-[11px] px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 hover:border-emerald-500/60 text-slate-300 hover:text-emerald-200 transition text-left cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1 bg-slate-950/50 border border-slate-800/80 rounded-xl p-3">
            {chatHistory.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 text-xs px-6">
                <Sparkles className="w-6 h-6 text-emerald-400 mb-2" />
                Click any quick question above or type your own question below — BachatBrain AI replies using your live numbers.
              </div>
            ) : (
              chatHistory.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 ${
                      m.role === 'user'
                        ? 'bg-emerald-500 text-slate-950 font-medium text-xs'
                        : 'bg-slate-800/90 text-slate-100 border border-slate-700'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <div className="whitespace-pre-wrap">{m.content}</div>
                    ) : (
                      <FormattedMarkdown text={m.content} />
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-slate-800 text-slate-300 rounded-2xl px-3.5 py-2 text-xs flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  Analyzing your numbers...
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(question);
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t?.askPlaceholder || 'Ask AI how to save more or handle an emergency expense...'}
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 outline-none"
            />
            <button
              type="submit"
              disabled={sending || !question.trim()}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {t?.send || 'Send'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
