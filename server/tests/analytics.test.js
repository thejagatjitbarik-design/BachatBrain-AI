import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { formatYearMonth } from '../db.js';
import { createStore } from '../store.js';
import { computeProfileAnalytics } from '../analytics.js';
import { askSavingsBrain } from '../aiAdvisor.js';
import { createApp } from '../app.js';

test('Scenario A (Salaried ₹20k, ₹18.4k fixed, ₹280/day food) triggers overspend & deficit alerts', () => {
  const now = new Date(2026, 11, 8);
  const profile = {
    id: 1,
    slug: 'person-a',
    name: 'Person A',
    role_label: 'Salaried Job Holder',
    income_mode: 'salaried',
    monthly_salary: 20000,
    daily_income_target: 0,
    savings_goal_monthly: 2000,
  };
  const fixedExpenses = [
    { id: 1, title: 'House Rent', category: 'housing', monthly_amount: 3000, is_active: 1 },
    { id: 2, title: 'Scooty Rent', category: 'transport', monthly_amount: 6000, is_active: 1 },
    { id: 3, title: 'Loan EMI', category: 'loan', monthly_amount: 9000, is_active: 1 },
    { id: 4, title: 'Mobile Recharge', category: 'utilities', monthly_amount: 400, is_active: 1 },
  ];
  const dailyEntries = [];
  for (let d = 1; d <= 8; d++) {
    const date = `2026-12-${String(d).padStart(2, '0')}`;
    dailyEntries.push(
      { entry_date: date, entry_type: 'expense', category: 'tiffin', title: 'Tiffin', amount: 40 },
      { entry_date: date, entry_type: 'expense', category: 'lunch', title: 'Lunch', amount: 100 },
      { entry_date: date, entry_type: 'expense', category: 'snacks', title: 'Snacks', amount: 40 },
      { entry_date: date, entry_type: 'expense', category: 'dinner', title: 'Dinner', amount: 100 }
    );
  }

  const summary = computeProfileAnalytics({
    profile,
    fixedExpenses,
    dailyEntries,
    targetMonth: '2026-12',
    now,
  });

  assert.equal(summary.expenses.totalFixedMonthly, 18400);
  assert.equal(summary.income.actualMonthlyIncome, 20000);
  assert.equal(summary.expenses.avgDailyVariableOnActiveDays, 280);
  assert.ok(summary.projections.projectedMonthlySurplus < -6000);
  assert.ok(summary.alerts.some((a) => a.id === 'projected-monthly-deficit'));
  assert.ok(summary.alerts.some((a) => a.id === 'actual-deficit'));
  assert.ok(summary.ruleBasedSuggestions.some((s) => s.id === 'home-cooking-swap'));
});

test('Scenario B (Swiggy Delivery Partner) tracks daily variable income and break-even target', () => {
  const now = new Date(2026, 11, 4);
  const profile = {
    id: 2,
    slug: 'person-b',
    name: 'Person B',
    role_label: 'Swiggy Partner',
    income_mode: 'daily_gig',
    monthly_salary: 0,
    daily_income_target: 800,
    savings_goal_monthly: 2500,
  };
  const fixedExpenses = [
    { id: 1, title: 'House Rent', category: 'housing', monthly_amount: 3000, is_active: 1 },
    { id: 2, title: 'Scooty Rent', category: 'transport', monthly_amount: 6000, is_active: 1 },
    { id: 3, title: 'Loan EMI', category: 'loan', monthly_amount: 9000, is_active: 1 },
    { id: 4, title: 'Mobile Recharge', category: 'utilities', monthly_amount: 400, is_active: 1 },
  ];
  const dailyEntries = [
    { entry_date: '2026-12-01', entry_type: 'income', category: 'delivery_earnings', title: 'Swiggy', amount: 700 },
    { entry_date: '2026-12-02', entry_type: 'income', category: 'delivery_earnings', title: 'Swiggy', amount: 650 },
    { entry_date: '2026-12-03', entry_type: 'income', category: 'delivery_earnings', title: 'Swiggy', amount: 800 },
    { entry_date: '2026-12-04', entry_type: 'income', category: 'delivery_earnings', title: 'Swiggy', amount: 600 },
    { entry_date: '2026-12-04', entry_type: 'expense', category: 'lunch', title: 'Lunch', amount: 100 },
    { entry_date: '2026-12-04', entry_type: 'expense', category: 'dinner', title: 'Dinner', amount: 100 },
    { entry_date: '2026-12-04', entry_type: 'expense', category: 'tiffin', title: 'Tiffin', amount: 40 },
    { entry_date: '2026-12-04', entry_type: 'expense', category: 'snacks', title: 'Snacks', amount: 40 },
  ];

  const summary = computeProfileAnalytics({
    profile,
    fixedExpenses,
    dailyEntries,
    targetMonth: '2026-12',
    now,
  });

  assert.equal(summary.income.workedDaysCount, 4);
  assert.equal(summary.income.avgDailyEarned, 688);
  assert.ok(summary.dailyTargets.gigDailyBreakEven > 800);
  assert.ok(summary.alerts.some((a) => a.id === 'today-overspend'));
});

test('One-time expenses are counted once and mid-month high/low gig days project accurately', () => {
  const now = new Date(2026, 11, 8); // Dec 8 (23 days remaining)
  const profile = {
    id: 3,
    slug: 'gig-mid-month',
    name: 'Jagatjit',
    role_label: 'Swiggy Partner',
    income_mode: 'daily_gig',
    monthly_salary: 0,
    daily_income_target: 800,
    savings_goal_monthly: 2000,
  };
  const dailyEntries = [
    { entry_date: '2026-12-07', entry_type: 'income', entry_scope: 'daily', category: 'delivery_earnings', title: 'High Shift', amount: 1200 },
    { entry_date: '2026-12-08', entry_type: 'income', entry_scope: 'daily', category: 'delivery_earnings', title: 'Low Shift', amount: 400 },
    { entry_date: '2026-12-07', entry_type: 'expense', entry_scope: 'daily', category: 'lunch', title: 'Food', amount: 200 },
    { entry_date: '2026-12-08', entry_type: 'expense', entry_scope: 'daily', category: 'lunch', title: 'Food', amount: 200 },
    { entry_date: '2026-12-08', entry_type: 'expense', entry_scope: 'one_time', category: 'other', title: 'Rain Jacket', amount: 629 },
  ];

  const summary = computeProfileAnalytics({
    profile,
    fixedExpenses: [],
    dailyEntries,
    targetMonth: '2026-12',
    now,
  });

  assert.equal(summary.income.highDayEarned, 1200);
  assert.equal(summary.income.lowDayEarned, 400);
  assert.equal(summary.income.avgDailyEarned, 800);
  // Active span Dec 7..8 = 2 days -> run rate 800/day -> 1600 + 23*800 = 20000
  assert.equal(summary.projections.projectedMonthlyIncome, 20000);
  // Daily habit = 200/day -> 400 + 23*200 = 5000, PLUS one-time 629 = 5629 (NOT 629*31!)
  assert.equal(summary.expenses.loggedOneTimeExpenses, 629);
  assert.equal(summary.projections.projectedMonthlyHabitExpenses, 5000);
  assert.equal(summary.projections.projectedMonthlyOutflow, 5629);
  assert.equal(summary.projections.projectedMonthlySurplus, 14371);
});

test('Zero-seed database, user registration/isolation, CSV export, Admin Panel, and self-delete work end-to-end', async () => {
  const store = await createStore({ dbPath: ':memory:' });
  const app = await createApp(store);

  // Verify clean database starts with zero demo entries or bills
  const diag = await store.getDiagnosticsCount();
  assert.equal(diag.fixedExpenses, 0);
  assert.equal(diag.dailyEntries, 0);
  assert.equal(diag.regularUsers, 0);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated access must fail
    const unauthRes = await fetch(`${baseUrl}/api/profiles`);
    assert.equal(unauthRes.status, 401);

    // 2. Register User A (salaried)
    const regARes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Amit Job',
        phone: '9876543210',
        password: 'pass1234',
        role_label: 'Job Holder',
        income_mode: 'salaried',
        monthly_salary: 20000,
        savings_goal_monthly: 2000,
      }),
    });
    assert.equal(regARes.status, 201);
    const regA = await regARes.json();
    assert.equal(regA.user.role, 'user');

    const headersA = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regA.token}`,
    };

    const profARes = await fetch(`${baseUrl}/api/profiles`, { headers: headersA });
    const { profiles: profsA } = await profARes.json();
    assert.equal(profsA.length, 1);
    const profileAId = profsA[0].id;

    // Starts completely empty
    const month = formatYearMonth();
    const dashARes = await fetch(`${baseUrl}/api/profiles/${profileAId}/dashboard?month=${month}`, {
      headers: headersA,
    });
    const dashA = await dashARes.json();
    assert.equal(dashA.entries.length, 0);
    assert.equal(dashA.summary.fixedExpenses.length, 0);

    // Add fixed bill & daily entry + formula-injection check in CSV
    await fetch(`${baseUrl}/api/profiles/${profileAId}/fixed-expenses`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        title: 'House Rent',
        category: 'housing',
        monthly_amount: 3000,
        due_day: 5,
      }),
    });
    const addEntryRes = await fetch(`${baseUrl}/api/profiles/${profileAId}/entries`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        entry_date: `${month}-01`,
        entry_type: 'expense',
        entry_scope: 'daily',
        category: 'other',
        title: '=CMD()',
        amount: 120,
      }),
    });
    const addedEntry = await addEntryRes.json();

    // Toggle entry_scope via PATCH /api/entries/:id
    const patchEntryRes = await fetch(`${baseUrl}/api/entries/${addedEntry.entry.id}`, {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({ entry_scope: 'one_time' }),
    });
    assert.equal(patchEntryRes.status, 200);
    const patchedEntry = await patchEntryRes.json();
    assert.equal(patchedEntry.entry.entry_scope, 'one_time');

    const csvRes = await fetch(`${baseUrl}/api/profiles/${profileAId}/export.csv?month=${month}`, {
      headers: headersA,
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes(`"'=CMD()"`));

    // 3. Register User B (Swiggy) and verify strict isolation + no admin access
    const regBRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bikash Rider',
        phone: '9123456789',
        password: 'pass1234',
        role_label: 'Swiggy Partner',
        income_mode: 'daily_gig',
        daily_income_target: 800,
      }),
    });
    assert.equal(regBRes.status, 201);
    const regB = await regBRes.json();
    const headersB = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regB.token}`,
    };

    // User B cannot view User A's profile or Admin overview
    const crossRes = await fetch(`${baseUrl}/api/profiles/${profileAId}/dashboard?month=${month}`, {
      headers: headersB,
    });
    assert.equal(crossRes.status, 403);

    const userAdminRes = await fetch(`${baseUrl}/api/admin/overview?month=${month}`, {
      headers: headersB,
    });
    assert.equal(userAdminRes.status, 403);

    // 4. Admin login & full inspection of users
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: process.env.ADMIN_PHONE || '9999999999',
        password: process.env.ADMIN_PASSWORD || 'Admin@1234',
        portal: 'admin',
      }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLogin = await adminLoginRes.json();
    const headersAdmin = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminLogin.token}`,
    };

    const overviewRes = await fetch(`${baseUrl}/api/admin/overview?month=${month}`, {
      headers: headersAdmin,
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.stats.totalUsers, 2);

    const inspectARes = await fetch(`${baseUrl}/api/admin/users/${regA.user.id}?month=${month}`, {
      headers: headersAdmin,
    });
    assert.equal(inspectARes.status, 200);
    const inspectA = await inspectARes.json();
    assert.equal(inspectA.profiles[0].summary.fixedExpenses.length, 1);
    assert.equal(inspectA.profiles[0].entries.length, 1);

    // 5. User B deletes their own account (wrong password rejected, right password succeeds)
    const badDelRes = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: headersB,
      body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(badDelRes.status, 401);

    const goodDelBRes = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: headersB,
      body: JSON.stringify({ password: 'pass1234' }),
    });
    assert.equal(goodDelBRes.status, 200);

    const afterDelB = await fetch(`${baseUrl}/api/auth/me`, { headers: headersB });
    assert.equal(afterDelB.status, 401);

    // 6. Admin can also delete their own account with password confirmation
    const adminSelfDelRes = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'DELETE',
      headers: headersAdmin,
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD || 'Admin@1234' }),
    });
    assert.equal(adminSelfDelRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
  }
});

test('AI identity & Team DigitalMasW knowledge returns accurate brand info', async () => {
  const store = await createStore({ dbPath: ':memory:' });
  // Ensure offline deterministic mode for test by creating minimal mock store with empty key
  const mockStore = {
    getSetting: async () => '',
  };
  const summary = computeProfileAnalytics({
    profile: {
      id: '1',
      slug: 'u1',
      name: 'User',
      role_label: 'Job',
      income_mode: 'salaried',
      monthly_salary: 20000,
      daily_income_target: 0,
      savings_goal_monthly: 2000,
    },
    fixedExpenses: [],
    dailyEntries: [],
    targetMonth: '2026-12',
  });

  // Temporarily clear env key inside test scope to exercise deterministic DigitalMasW reply
  const prevKey = process.env.OPENAI_API_KEY;
  const prevAlias = process.env.API_KEY;
  process.env.OPENAI_API_KEY = '';
  process.env.API_KEY = '';
  try {
    const res = await askSavingsBrain(mockStore, summary, 'What is your name and who is your owner DigitalMasW?');
    assert.ok(res.reply.includes('BachatBrain AI'));
    assert.ok(res.reply.includes('Team DigitalMasW'));
    assert.ok(res.reply.includes('Jagatjit Barik'));
    assert.ok(res.reply.includes('digitalmasw.com'));
  } finally {
    process.env.OPENAI_API_KEY = prevKey;
    process.env.API_KEY = prevAlias;
    await store.close();
  }
});
