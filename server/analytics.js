import { formatYearMonth } from './db.js';

export function getDaysInMonth(yearMonth) {
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function roundINR(val) {
  return Math.round(Number(val) || 0);
}

function getDayNum(isoDate) {
  const parts = String(isoDate || '').split('-');
  return Number(parts[2]) || 1;
}

export function buildRuleBasedSuggestions(summary) {
  const suggestions = [];
  const {
    profile,
    income,
    expenses,
    foodAnalysis,
    projections,
    fixedExpenses,
    dailyTargets,
  } = summary;

  // 1. Outside Food vs Home Cooking Suggestion
  if (foodAnalysis.outsideFoodMonthlyProjected > 2000) {
    const potentialHomeCookCost = Math.round(foodAnalysis.outsideFoodMonthlyProjected * 0.42);
    const monthlySavings = Math.max(
      1500,
      roundINR(foodAnalysis.outsideFoodMonthlyProjected - potentialHomeCookCost)
    );
    suggestions.push({
      id: 'home-cooking-swap',
      priority: 'high',
      title: 'Switch Dinner & Morning Tiffin to Home Cooking',
      category: 'Food & Tiffin',
      estimatedMonthlySavings: monthlySavings,
      impactLabel: `Save ~₹${monthlySavings.toLocaleString('en-IN')}/month`,
      reason: `Outside fooding (Tiffin, Lunch, Snacks, Dinner) is running at ~₹${roundINR(foodAnalysis.avgDailyOutsideFood)}/day (₹${roundINR(foodAnalysis.outsideFoodMonthlyProjected).toLocaleString('en-IN')}/month). Cooking simple dinner + morning oats/poha at home 22 days/month cuts food costs by ~55%.`,
      actionStep:
        'Buy basic groceries (rice, dal, atta, eggs/veggies) weekly (~₹600/week) and carry home lunch or cook dinner at night.',
    });
  }

  // 2. Micro-leakage (Tiffin + Evening Snacks)
  const snacksAndTiffin =
    foodAnalysis.tiffinMonthlyProjected + foodAnalysis.snacksMonthlyProjected;
  if (snacksAndTiffin >= 1200) {
    const snackSave = roundINR(snacksAndTiffin * 0.6);
    suggestions.push({
      id: 'snack-tiffin-cap',
      priority: 'medium',
      title: 'Cap Morning Tiffin & Evening Snacks to ₹30/day Combined',
      category: 'Daily Habits',
      estimatedMonthlySavings: snackSave,
      impactLabel: `Save ~₹${snackSave.toLocaleString('en-IN')}/month`,
      reason: `Small ₹30–₹50 tea, tiffin, and evening snack spends quietly total ~₹${roundINR(snacksAndTiffin).toLocaleString('en-IN')}/month.`,
      actionStep:
        'Carry a water bottle and homemade snack/tea flask during work hours to eliminate impulse ₹40–₹50 stops.',
    });
  }

  // 3. One-Time Expense Spike Awareness
  if (expenses.loggedOneTimeExpenses > 0) {
    suggestions.push({
      id: 'one-time-control',
      priority: expenses.loggedOneTimeExpenses > 2000 ? 'high' : 'medium',
      title: `Plan & Cap One-Time Purchases (₹${roundINR(expenses.loggedOneTimeExpenses).toLocaleString('en-IN')} Logged)`,
      category: 'One-Time Purchases',
      estimatedMonthlySavings: roundINR(expenses.loggedOneTimeExpenses * 0.35),
      impactLabel: `Save ~₹${roundINR(expenses.loggedOneTimeExpenses * 0.35).toLocaleString('en-IN')}/month`,
      reason: `You logged ₹${roundINR(expenses.loggedOneTimeExpenses).toLocaleString('en-IN')} in one-time expenses this month. While these do not repeat daily, unplanned one-time buys quickly eat into gig/salary surplus.`,
      actionStep:
        'Wait 24 hours before non-urgent one-time purchases and create a separate ₹500/week buffer for bulk groceries, repairs, or gear.',
    });
  }

  // 4. Scooty / Vehicle Rent vs Ownership / Commute Optimization
  const transportFixed = fixedExpenses.find(
    (f) => f.is_active && (f.category === 'transport' || /scooty|bike|vehicle/i.test(f.title))
  );
  if (transportFixed && transportFixed.monthly_amount >= 3500) {
    const annualCost = roundINR(transportFixed.monthly_amount * 12);
    const estSaving = roundINR(transportFixed.monthly_amount * 0.5);
    suggestions.push({
      id: 'scooty-rent-review',
      priority: 'high',
      title: `Reduce ${transportFixed.title} Drain (₹${roundINR(transportFixed.monthly_amount).toLocaleString('en-IN')}/mo)`,
      category: 'Fixed Commitments',
      estimatedMonthlySavings: estSaving,
      impactLabel: `Save ~₹${estSaving.toLocaleString('en-IN')}/month`,
      reason: `Paying ₹${roundINR(transportFixed.monthly_amount).toLocaleString('en-IN')}/month for ${transportFixed.title} equals ₹${annualCost.toLocaleString('en-IN')}/year without owning an asset.`,
      actionStep:
        profile.income_mode === 'salaried'
          ? 'Switch to monthly metro/bus pass or shared commute if feasible, or convert rent into a low-EMI second-hand commuter bike (~₹2,500–3,000/mo).'
          : 'Compare rental fee against owning a pre-owned high-mileage bike/EV rental plan; reducing vehicle rent by ₹2,500–3,000/mo directly boosts take-home profit.',
    });
  }

  // 5. Loan Burden Optimization
  const loanFixed = fixedExpenses.find(
    (f) => f.is_active && (f.category === 'loan' || /loan|emi/i.test(f.title))
  );
  const monthlyIncomeRef = Math.max(
    1,
    projections.projectedMonthlyIncome || income.monthlySalary || 1
  );
  if (loanFixed && loanFixed.monthly_amount / monthlyIncomeRef > 0.25) {
    const loanRatio = Math.round((loanFixed.monthly_amount / monthlyIncomeRef) * 100);
    suggestions.push({
      id: 'loan-restructure',
      priority: 'high',
      title: `High Loan EMI Load (${loanRatio}% of Income)`,
      category: 'Debt Control',
      estimatedMonthlySavings: roundINR(loanFixed.monthly_amount * 0.25),
      impactLabel: `Free up ~₹${roundINR(loanFixed.monthly_amount * 0.25).toLocaleString('en-IN')}/month`,
      reason: `Your ₹${roundINR(loanFixed.monthly_amount).toLocaleString('en-IN')}/month EMI leaves very little room after rent and food.`,
      actionStep:
        'Avoid taking any new short-term loans/BNPL; check if extending tenure or refinancing high-interest loans can lower EMI while directing food savings toward closing the loan faster.',
    });
  }

  // 6. Gig Worker Earnings & High/Low Day Balancing (Person B)
  if (profile.income_mode === 'daily_gig') {
    const gapPerDay = Math.max(
      0,
      roundINR(dailyTargets.gigDailyBreakEven - (income.avgDailyEarned || 0))
    );
    if (gapPerDay > 0) {
      suggestions.push({
        id: 'gig-income-boost',
        priority: 'high',
        title: `Bridge ₹${gapPerDay}/day Shortfall with Peak-Slot Shifts`,
        category: 'Income Boost',
        estimatedMonthlySavings: gapPerDay * 26,
        impactLabel: `+₹${(gapPerDay * 26).toLocaleString('en-IN')}/month cashflow`,
        reason: `Your average earning on worked days is ₹${roundINR(income.avgDailyEarned)}/day (High: ₹${roundINR(income.highDayEarned)}, Low: ₹${roundINR(income.lowDayEarned)}), while daily costs + savings goal require ₹${roundINR(dailyTargets.gigDailyBreakEven)}/day.`,
        actionStep:
          'On high-earning days (₹900+), lock 25% away immediately so low-earning days (₹500–600) never push you into deficit. Prioritize lunch (12–3 PM) and dinner (7:30–11 PM) surge slots.',
      });
    } else if (income.highDayEarned > income.lowDayEarned && income.workedDaysCount >= 2) {
      suggestions.push({
        id: 'gig-high-low-buffer',
        priority: 'medium',
        title: 'Buffer High-Income Days Against Slow Days',
        category: 'Income Stability',
        estimatedMonthlySavings: roundINR((income.highDayEarned - income.lowDayEarned) * 4),
        impactLabel: `Stabilize cashflow`,
        reason: `Your daily earnings vary between ₹${roundINR(income.lowDayEarned)} and ₹${roundINR(income.highDayEarned)}.`,
        actionStep:
          'Save half of anything earned above your daily break-even target on peak days so slow weekday shifts stay stress-free.',
      });
    }
  } else if (projections.projectedMonthlySurplus < profile.savings_goal_monthly) {
    const gap = roundINR(profile.savings_goal_monthly - projections.projectedMonthlySurplus);
    suggestions.push({
      id: 'side-income-bridge',
      priority: 'medium',
      title: 'Weekend / Part-Time Income Cushion',
      category: 'Income + Savings',
      estimatedMonthlySavings: Math.min(gap, 4000),
      impactLabel: `+₹${Math.min(gap, 4000).toLocaleString('en-IN')}/month`,
      reason: `After ₹${roundINR(expenses.totalFixedMonthly).toLocaleString('en-IN')} fixed commitments on a ₹${roundINR(income.monthlySalary).toLocaleString('en-IN')} salary, cutting daily food alone may still leave a tight margin.`,
      actionStep:
        'Combine home-cooking savings with 2–3 weekend freelance/delivery hours (~₹500/weekend = ₹2,000/mo) until your loan EMI ends.',
    });
  }

  return suggestions;
}

export function computeProfileAnalytics({
  profile,
  fixedExpenses = [],
  dailyEntries = [],
  targetMonth,
  now = new Date(),
}) {
  const monthStr = targetMonth || formatYearMonth(now);
  const daysInMonth = getDaysInMonth(monthStr);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const isCurrentMonth = monthStr === formatYearMonth(now);
  const elapsedDays = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
  const remainingDays = Math.max(0, daysInMonth - elapsedDays);

  const activeFixed = fixedExpenses.filter((f) => Number(f.is_active) === 1);
  const totalFixedMonthly = activeFixed.reduce((sum, f) => sum + Number(f.monthly_amount || 0), 0);
  const dailyFixedBurn = totalFixedMonthly / daysInMonth;

  const monthEntries = dailyEntries.filter((e) => String(e.entry_date).startsWith(monthStr));
  const incomeEntries = monthEntries.filter((e) => e.entry_type === 'income');
  const expenseEntries = monthEntries.filter((e) => e.entry_type === 'expense');

  // Split Recurring Daily Habits vs One-Time items
  const dailyIncomeEntries = incomeEntries.filter((e) => e.entry_scope !== 'one_time');
  const oneTimeIncomeEntries = incomeEntries.filter((e) => e.entry_scope === 'one_time');

  const dailyHabitExpenseEntries = expenseEntries.filter((e) => e.entry_scope !== 'one_time');
  const oneTimeExpenseEntries = expenseEntries.filter((e) => e.entry_scope === 'one_time');

  const loggedDailyIncome = dailyIncomeEntries.reduce((s, e) => s + Number(e.amount || 0), 0);
  const loggedOneTimeIncome = oneTimeIncomeEntries.reduce((s, e) => s + Number(e.amount || 0), 0);
  const loggedMonthlyIncome = loggedDailyIncome + loggedOneTimeIncome;

  const loggedDailyHabitExpenses = dailyHabitExpenseEntries.reduce(
    (s, e) => s + Number(e.amount || 0),
    0
  );
  const loggedOneTimeExpenses = oneTimeExpenseEntries.reduce(
    (s, e) => s + Number(e.amount || 0),
    0
  );
  const loggedMonthlyVariable = loggedDailyHabitExpenses + loggedOneTimeExpenses;

  // Group daily income by date for high/low/avg statistics
  const dailyIncomeByDate = new Map();
  for (const e of dailyIncomeEntries) {
    dailyIncomeByDate.set(
      e.entry_date,
      (dailyIncomeByDate.get(e.entry_date) || 0) + Number(e.amount || 0)
    );
  }
  const dayIncomeValues = Array.from(dailyIncomeByDate.values());
  const workedDaysCount = dayIncomeValues.length;
  const avgDailyEarned = workedDaysCount > 0 ? loggedDailyIncome / workedDaysCount : 0;
  const highDayEarned = dayIncomeValues.length > 0 ? Math.max(...dayIncomeValues) : 0;
  const lowDayEarned = dayIncomeValues.length > 0 ? Math.min(...dayIncomeValues) : 0;

  // Group daily habit expenses by date
  const dailyHabitByDate = new Map();
  for (const e of dailyHabitExpenseEntries) {
    dailyHabitByDate.set(
      e.entry_date,
      (dailyHabitByDate.get(e.entry_date) || 0) + Number(e.amount || 0)
    );
  }
  const spendDaysCount = dailyHabitByDate.size;

  // Active span from first logged day in this month (prevents mid-month registration distortion)
  const incomeDaysPast = dailyIncomeEntries
    .map((e) => getDayNum(e.entry_date))
    .filter((d) => d <= elapsedDays);
  const firstIncomeDay = incomeDaysPast.length > 0 ? Math.min(...incomeDaysPast) : elapsedDays;
  const incomeActiveSpanDays = Math.max(1, elapsedDays - firstIncomeDay + 1);

  const habitDaysPast = dailyHabitExpenseEntries
    .map((e) => getDayNum(e.entry_date))
    .filter((d) => d <= elapsedDays);
  const firstHabitDay = habitDaysPast.length > 0 ? Math.min(...habitDaysPast) : elapsedDays;
  const habitActiveSpanDays = Math.max(1, elapsedDays - firstHabitDay + 1);

  const isSalaried = profile.income_mode === 'salaried';
  const monthlySalary = Number(profile.monthly_salary || 0);
  const savingsGoalMonthly = Number(profile.savings_goal_monthly || 0);

  const actualMonthlyIncome = isSalaried
    ? monthlySalary + loggedMonthlyIncome
    : loggedMonthlyIncome;

  const dailyIncomeRunRate = loggedDailyIncome / incomeActiveSpanDays;
  const projectedMonthlyIncome = isSalaried
    ? actualMonthlyIncome
    : workedDaysCount > 0
      ? loggedMonthlyIncome + remainingDays * dailyIncomeRunRate
      : loggedOneTimeIncome;

  const avgDailyVariableOnActiveDays =
    spendDaysCount > 0 ? loggedDailyHabitExpenses / spendDaysCount : 0;
  const dailyHabitRunRate =
    spendDaysCount > 0 ? loggedDailyHabitExpenses / habitActiveSpanDays : 0;

  // Project ONLY daily repeating expenses forward; one-time expenses count once!
  const projectedMonthlyHabitExpenses =
    loggedDailyHabitExpenses + remainingDays * dailyHabitRunRate;
  const projectedMonthlyVariable = projectedMonthlyHabitExpenses + loggedOneTimeExpenses;

  const totalActualOutflowToDate = totalFixedMonthly + loggedMonthlyVariable;
  const projectedMonthlyOutflow = totalFixedMonthly + projectedMonthlyVariable;
  const projectedMonthlySurplus = projectedMonthlyIncome - projectedMonthlyOutflow;
  const actualBalanceToDate = actualMonthlyIncome - totalActualOutflowToDate;

  const dailyIncomeBaseline = isSalaried
    ? actualMonthlyIncome / daysInMonth
    : dailyIncomeRunRate;

  const rawDailyAllowanceAfterFixedAndSavings =
    (projectedMonthlyIncome - totalFixedMonthly - loggedOneTimeExpenses - savingsGoalMonthly) /
    daysInMonth;
  const rawDailyAllowanceAfterFixedOnly =
    (projectedMonthlyIncome - totalFixedMonthly - loggedOneTimeExpenses) / daysInMonth;

  const safeDailyVariableLimit = Math.max(0, rawDailyAllowanceAfterFixedAndSavings);
  const maxBreakEvenVariableDaily = Math.max(0, rawDailyAllowanceAfterFixedOnly);

  const gigDailyBreakEven =
    dailyFixedBurn +
    avgDailyVariableOnActiveDays +
    (loggedOneTimeExpenses + savingsGoalMonthly) / daysInMonth;

  // Today's exact numbers
  const referenceDate = isCurrentMonth
    ? todayStr
    : `${monthStr}-${String(daysInMonth).padStart(2, '0')}`;
  const todayIncomeLogged = incomeEntries
    .filter((e) => e.entry_date === referenceDate)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const todayHabitSpend = dailyHabitExpenseEntries
    .filter((e) => e.entry_date === referenceDate)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const todayOneTimeSpend = oneTimeExpenseEntries
    .filter((e) => e.entry_date === referenceDate)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const todayVariableSpend = todayHabitSpend + todayOneTimeSpend;

  const todayEffectiveIncome = isSalaried
    ? monthlySalary / daysInMonth + todayIncomeLogged
    : todayIncomeLogged;
  const todayTotalBurn = todayVariableSpend + dailyFixedBurn;
  const todayNet = todayEffectiveIncome - todayTotalBurn;

  // Fooding breakdown (daily habit food entries only)
  const foodCategories = new Set(['tiffin', 'lunch', 'snacks', 'dinner']);
  const sumHabitByCat = (cat) =>
    dailyHabitExpenseEntries
      .filter((e) => e.category === cat)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const outsideFoodTotal = dailyHabitExpenseEntries
    .filter((e) => foodCategories.has(e.category))
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const homeCookingTotal = sumHabitByCat('home_cooking');

  const outsideFoodActiveDays = Math.max(1, spendDaysCount);
  const avgDailyOutsideFood = spendDaysCount > 0 ? outsideFoodTotal / outsideFoodActiveDays : 0;
  const outsideFoodMonthlyProjected = avgDailyOutsideFood * daysInMonth;

  const tiffinMonthlyProjected =
    spendDaysCount > 0 ? (sumHabitByCat('tiffin') / outsideFoodActiveDays) * daysInMonth : 0;
  const snacksMonthlyProjected =
    spendDaysCount > 0 ? (sumHabitByCat('snacks') / outsideFoodActiveDays) * daysInMonth : 0;

  // Category aggregation
  const expenseCatMap = new Map();
  for (const e of expenseEntries) {
    expenseCatMap.set(e.category, (expenseCatMap.get(e.category) || 0) + Number(e.amount || 0));
  }
  const expenseByCategory = Array.from(expenseCatMap.entries())
    .map(([category, amount]) => ({ category, amount: roundINR(amount) }))
    .sort((a, b) => b.amount - a.amount);

  const fixedByCategoryMap = new Map();
  for (const f of activeFixed) {
    fixedByCategoryMap.set(
      f.category,
      (fixedByCategoryMap.get(f.category) || 0) + Number(f.monthly_amount || 0)
    );
  }
  const fixedByCategory = Array.from(fixedByCategoryMap.entries())
    .map(([category, amount]) => ({ category, amount: roundINR(amount) }))
    .sort((a, b) => b.amount - a.amount);

  // Daily Ledger
  const dailyLedger = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${monthStr}-${String(day).padStart(2, '0')}`;
    const dayIncomeEntries = incomeEntries.filter((e) => e.entry_date === date);
    const dayExpenseEntries = expenseEntries.filter((e) => e.entry_date === date);

    const loggedInc = dayIncomeEntries.reduce((s, e) => s + Number(e.amount || 0), 0);
    const varExp = dayExpenseEntries.reduce((s, e) => s + Number(e.amount || 0), 0);
    const effectiveIncome = isSalaried ? monthlySalary / daysInMonth + loggedInc : loggedInc;
    const totalOutflow = varExp + dailyFixedBurn;
    const net = effectiveIncome - totalOutflow;

    const hasActivity = dayIncomeEntries.length > 0 || dayExpenseEntries.length > 0;
    let status = 'idle';
    if (day <= elapsedDays || hasActivity) {
      if (net < -1) {
        status = 'deficit';
      } else if (net < (savingsGoalMonthly / daysInMonth) * 0.8) {
        status = 'near_limit';
      } else {
        status = 'surplus';
      }
    }

    dailyLedger.push({
      day,
      date,
      loggedIncome: roundINR(loggedInc),
      effectiveIncome: roundINR(effectiveIncome),
      variableExpense: roundINR(varExp),
      fixedShare: roundINR(dailyFixedBurn),
      totalOutflow: roundINR(totalOutflow),
      net: roundINR(net),
      status,
      entryCount: dayIncomeEntries.length + dayExpenseEntries.length,
    });
  }

  // Generate real-time alerts
  const alerts = [];

  if (
    totalActualOutflowToDate > actualMonthlyIncome &&
    (actualMonthlyIncome > 0 || totalActualOutflowToDate > 0)
  ) {
    const deficitNow = roundINR(totalActualOutflowToDate - actualMonthlyIncome);
    alerts.push({
      id: 'actual-deficit',
      severity: 'critical',
      title: 'Overspend Alert: Outflow Exceeds Income!',
      message: `Your fixed monthly bills (₹${roundINR(totalFixedMonthly).toLocaleString('en-IN')}) + logged spending (₹${roundINR(loggedMonthlyVariable).toLocaleString('en-IN')}) exceed month-to-date income by ₹${deficitNow.toLocaleString('en-IN')}.`,
      metricValue: -deficitNow,
    });
  }

  if (projectedMonthlySurplus < 0) {
    const projDeficit = roundINR(Math.abs(projectedMonthlySurplus));
    alerts.push({
      id: 'projected-monthly-deficit',
      severity: 'critical',
      title: `Projected Month-End Deficit: -₹${projDeficit.toLocaleString('en-IN')}`,
      message: `Based on ~₹${roundINR(dailyHabitRunRate)}/day recurring spending${loggedOneTimeExpenses > 0 ? ` + ₹${roundINR(loggedOneTimeExpenses).toLocaleString('en-IN')} one-time purchases` : ''}, monthly outflow will reach ₹${roundINR(projectedMonthlyOutflow).toLocaleString('en-IN')} vs projected income of ₹${roundINR(projectedMonthlyIncome).toLocaleString('en-IN')}.`,
      metricValue: -projDeficit,
    });
  }

  if (todayTotalBurn > todayEffectiveIncome && (todayVariableSpend > 0 || (!isSalaried && totalFixedMonthly > 0))) {
    const todayShort = roundINR(todayTotalBurn - todayEffectiveIncome);
    if (!isSalaried && todayIncomeLogged === 0 && todayVariableSpend === 0) {
      alerts.push({
        id: 'today-no-income-yet',
        severity: 'warning',
        title: 'No Daily Income Logged Yet Today',
        message: `Today's fixed bill share alone is ₹${roundINR(dailyFixedBurn)}. Log your earnings to track against your ₹${roundINR(gigDailyBreakEven)} break-even target.`,
        metricValue: -roundINR(dailyFixedBurn),
      });
    } else {
      alerts.push({
        id: 'today-overspend',
        severity: 'warning',
        title: `Today's Outflow Exceeded Today's Income by ₹${todayShort.toLocaleString('en-IN')}`,
        message: `Today's spend (₹${roundINR(todayVariableSpend)}${todayOneTimeSpend > 0 ? `, incl. ₹${roundINR(todayOneTimeSpend)} one-time` : ''}) + daily fixed share (₹${roundINR(dailyFixedBurn)}) = ₹${roundINR(todayTotalBurn)}, vs today's income/allowance of ₹${roundINR(todayEffectiveIncome)}.`,
        metricValue: -todayShort,
      });
    }
  }

  if (projectedMonthlyIncome > 0 && totalFixedMonthly / projectedMonthlyIncome > 0.65) {
    const fixedPct = Math.round((totalFixedMonthly / projectedMonthlyIncome) * 100);
    alerts.push({
      id: 'high-fixed-ratio',
      severity: 'warning',
      title: `Fixed Commitments Take ${fixedPct}% of Income`,
      message: `₹${roundINR(totalFixedMonthly).toLocaleString('en-IN')} in monthly rent/scooty/loan/mobile leaves only ₹${roundINR(Math.max(0, projectedMonthlyIncome - totalFixedMonthly)).toLocaleString('en-IN')}/month for daily food, emergencies, and savings.`,
      metricValue: fixedPct,
    });
  }

  if (projectedMonthlySurplus >= savingsGoalMonthly && projectedMonthlyIncome > 0) {
    alerts.push({
      id: 'savings-on-track',
      severity: 'success',
      title: `On Track to Save ₹${roundINR(projectedMonthlySurplus).toLocaleString('en-IN')} This Month`,
      message: `Your projected surplus covers your ₹${roundINR(savingsGoalMonthly).toLocaleString('en-IN')} monthly savings goal. Keep daily recurring spend under ₹${roundINR(safeDailyVariableLimit)}/day.`,
      metricValue: roundINR(projectedMonthlySurplus),
    });
  } else if (projectedMonthlySurplus >= 0 && savingsGoalMonthly > 0) {
    const shortGoal = roundINR(savingsGoalMonthly - projectedMonthlySurplus);
    alerts.push({
      id: 'savings-goal-gap',
      severity: 'info',
      title: `₹${shortGoal.toLocaleString('en-IN')} Short of Monthly Savings Goal`,
      message: `You're projected to end positive (₹${roundINR(projectedMonthlySurplus).toLocaleString('en-IN')}), which is ₹${shortGoal.toLocaleString('en-IN')} shy of your ₹${roundINR(savingsGoalMonthly).toLocaleString('en-IN')} goal.`,
      metricValue: -shortGoal,
    });
  }

  const summary = {
    month: monthStr,
    daysInMonth,
    elapsedDays,
    referenceDate,
    profile: {
      id: profile.id,
      slug: profile.slug,
      name: profile.name,
      role_label: profile.role_label,
      income_mode: profile.income_mode,
      monthly_salary: roundINR(monthlySalary),
      daily_income_target: roundINR(profile.daily_income_target),
      savings_goal_monthly: roundINR(savingsGoalMonthly),
      currency: profile.currency || 'INR',
      notes: profile.notes || '',
    },
    income: {
      monthlySalary: roundINR(monthlySalary),
      loggedMonthlyIncome: roundINR(loggedMonthlyIncome),
      loggedDailyIncome: roundINR(loggedDailyIncome),
      loggedOneTimeIncome: roundINR(loggedOneTimeIncome),
      actualMonthlyIncome: roundINR(actualMonthlyIncome),
      workedDaysCount,
      avgDailyEarned: roundINR(avgDailyEarned),
      highDayEarned: roundINR(highDayEarned),
      lowDayEarned: roundINR(lowDayEarned),
      calendarDailyAvgIncome: roundINR(dailyIncomeRunRate),
      todayIncomeLogged: roundINR(todayIncomeLogged),
      todayEffectiveIncome: roundINR(todayEffectiveIncome),
      dailyIncomeBaseline: roundINR(dailyIncomeBaseline),
    },
    expenses: {
      totalFixedMonthly: roundINR(totalFixedMonthly),
      dailyFixedBurn: roundINR(dailyFixedBurn),
      loggedMonthlyVariable: roundINR(loggedMonthlyVariable),
      loggedDailyHabitExpenses: roundINR(loggedDailyHabitExpenses),
      loggedOneTimeExpenses: roundINR(loggedOneTimeExpenses),
      totalActualOutflowToDate: roundINR(totalActualOutflowToDate),
      spendDaysCount,
      avgDailyVariableOnActiveDays: roundINR(avgDailyVariableOnActiveDays),
      avgDailyVariableElapsed: roundINR(dailyHabitRunRate),
      todayVariableSpend: roundINR(todayVariableSpend),
      todayHabitSpend: roundINR(todayHabitSpend),
      todayOneTimeSpend: roundINR(todayOneTimeSpend),
      todayTotalBurn: roundINR(todayTotalBurn),
      todayNet: roundINR(todayNet),
    },
    dailyTargets: {
      safeDailyVariableLimit: roundINR(safeDailyVariableLimit),
      maxBreakEvenVariableDaily: roundINR(maxBreakEvenVariableDaily),
      rawDailyAllowanceAfterFixedAndSavings: roundINR(rawDailyAllowanceAfterFixedAndSavings),
      gigDailyBreakEven: roundINR(gigDailyBreakEven),
    },
    projections: {
      projectedMonthlyIncome: roundINR(projectedMonthlyIncome),
      projectedMonthlyHabitExpenses: roundINR(projectedMonthlyHabitExpenses),
      projectedMonthlyVariable: roundINR(projectedMonthlyVariable),
      projectedMonthlyOutflow: roundINR(projectedMonthlyOutflow),
      projectedMonthlySurplus: roundINR(projectedMonthlySurplus),
      actualBalanceToDate: roundINR(actualBalanceToDate),
      savingsGoalProgressPct:
        savingsGoalMonthly > 0
          ? Math.max(0, Math.min(100, Math.round((projectedMonthlySurplus / savingsGoalMonthly) * 100)))
          : projectedMonthlySurplus > 0
            ? 100
            : 0,
    },
    foodAnalysis: {
      outsideFoodTotal: roundINR(outsideFoodTotal),
      homeCookingTotal: roundINR(homeCookingTotal),
      avgDailyOutsideFood: roundINR(avgDailyOutsideFood),
      outsideFoodMonthlyProjected: roundINR(outsideFoodMonthlyProjected),
      tiffinMonthlyProjected: roundINR(tiffinMonthlyProjected),
      snacksMonthlyProjected: roundINR(snacksMonthlyProjected),
    },
    fixedExpenses,
    expenseByCategory,
    fixedByCategory,
    dailyLedger,
    alerts,
  };

  summary.ruleBasedSuggestions = buildRuleBasedSuggestions(summary);
  return summary;
}
