import React, { useState } from 'react';
import { formatINR } from '../api.js';

const CATEGORY_LABELS = {
  tiffin: 'Morning Tiffin',
  lunch: 'Lunch',
  snacks: 'Evening Snacks',
  dinner: 'Dinner',
  home_cooking: 'Home Cooking',
  fuel: 'Fuel / Petrol',
  other: 'Other',
  housing: 'House Rent',
  transport: 'Scooty / Vehicle',
  loan: 'Loan / EMI',
  utilities: 'Mobile / Internet',
};

const CATEGORY_COLORS = {
  loan: 'bg-rose-500',
  transport: 'bg-orange-500',
  housing: 'bg-amber-500',
  utilities: 'bg-sky-500',
  dinner: 'bg-pink-500',
  lunch: 'bg-purple-500',
  tiffin: 'bg-indigo-400',
  snacks: 'bg-yellow-500',
  home_cooking: 'bg-emerald-500',
  fuel: 'bg-cyan-500',
  other: 'bg-slate-400',
};

export function DailyCashflowChart({ ledger, elapsedDays }) {
  const [hovered, setHovered] = useState(null);
  const visibleDays = ledger.filter((d) => d.day <= elapsedDays || d.entryCount > 0);
  const maxVal = Math.max(
    100,
    ...visibleDays.map((d) => Math.max(d.effectiveIncome, d.totalOutflow))
  );

  if (visibleDays.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-slate-400 text-sm">
        No daily entries logged for this month yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />
            Daily Income / Allowance
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-400 inline-block" />
            Total Outflow (Food + Fixed Share)
          </span>
        </div>
        {hovered ? (
          <div className="text-slate-200 font-medium">
            {hovered.date}: Income {formatINR(hovered.effectiveIncome)} · Outflow{' '}
            {formatINR(hovered.totalOutflow)} ({hovered.net >= 0 ? '+' : ''}
            {formatINR(hovered.net)})
          </div>
        ) : (
          <span>Hover a day bar for exact breakdown</span>
        )}
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="min-w-[520px] h-52 flex items-end gap-1.5 pt-4 px-2 border-b border-slate-800">
          {visibleDays.map((day) => {
            const incHeight = Math.max(4, Math.round((day.effectiveIncome / maxVal) * 168));
            const outHeight = Math.max(4, Math.round((day.totalOutflow / maxVal) * 168));
            const isDeficit = day.net < 0;

            return (
              <div
                key={day.date}
                onMouseEnter={() => setHovered(day)}
                onMouseLeave={() => setHovered(null)}
                className="flex-1 min-w-[20px] flex flex-col items-center group cursor-pointer"
              >
                <div className="w-full flex items-end justify-center gap-0.5 h-44">
                  <div
                    style={{ height: `${incHeight}px` }}
                    className="w-2.5 rounded-t bg-emerald-400/85 group-hover:bg-emerald-300 transition-all"
                    title={`${day.date} Income: ${formatINR(day.effectiveIncome)}`}
                  />
                  <div
                    style={{ height: `${outHeight}px` }}
                    className={`w-2.5 rounded-t transition-all ${
                      isDeficit
                        ? 'bg-rose-500/90 group-hover:bg-rose-400'
                        : 'bg-amber-400/85 group-hover:bg-amber-300'
                    }`}
                    title={`${day.date} Outflow: ${formatINR(day.totalOutflow)}`}
                  />
                </div>
                <span
                  className={`mt-1.5 text-[10px] font-medium ${
                    isDeficit ? 'text-rose-400' : 'text-slate-400'
                  }`}
                >
                  {day.day}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function OutflowBreakdownCard({ summary }) {
  const { fixedExpenses, expenseByCategory, projections, expenses } = summary;
  const activeFixed = fixedExpenses.filter((f) => Number(f.is_active) === 1);

  const combinedRows = [
    ...activeFixed.map((f) => ({
      key: `fixed-${f.id}`,
      label: `${f.title} (Fixed/mo)`,
      category: f.category,
      amount: f.monthly_amount,
    })),
    ...expenseByCategory.map((e) => ({
      key: `var-${e.category}`,
      label: `${CATEGORY_LABELS[e.category] || e.category} (Logged MTD)`,
      category: e.category,
      amount: e.amount,
    })),
  ].sort((a, b) => b.amount - a.amount);

  const totalBarBase = Math.max(
    1,
    expenses.totalActualOutflowToDate || projections.projectedMonthlyOutflow
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
          <div className="text-slate-400">Fixed Bills / Mo</div>
          <div className="text-base font-semibold text-amber-300 mt-0.5">
            {formatINR(expenses.totalFixedMonthly)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {formatINR(expenses.dailyFixedBurn)} / day share
          </div>
        </div>
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
          <div className="text-slate-400">Daily Habits (Proj)</div>
          <div className="text-base font-semibold text-rose-300 mt-0.5">
            {formatINR(projections.projectedMonthlyHabitExpenses)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Avg {formatINR(expenses.avgDailyVariableOnActiveDays)} / active day
          </div>
        </div>
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
          <div className="text-slate-400">One-Time Buys</div>
          <div className="text-base font-semibold text-purple-300 mt-0.5">
            {formatINR(expenses.loggedOneTimeExpenses)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Counted once</div>
        </div>
      </div>

      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
        {combinedRows.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-500">
            No fixed bills or daily expenses logged yet. Add your own entries to see the breakdown.
          </div>
        ) : (
          combinedRows.map((row) => {
            const pct = Math.min(100, Math.round((row.amount / totalBarBase) * 100));
            const color = CATEGORY_COLORS[row.category] || 'bg-slate-400';
            return (
              <div key={row.key} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-200 truncate pr-2">{row.label}</span>
                  <span className="text-slate-300 font-medium shrink-0">
                    {formatINR(row.amount)} ({pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
