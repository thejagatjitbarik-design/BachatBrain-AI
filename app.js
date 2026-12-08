import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { formatYearMonth, getCategoriesMeta } from './db.js';
import { computeProfileAnalytics } from './analytics.js';
import {
  askSavingsBrain,
  generateAutoSavingsPlan,
  getPublicAIConfig,
} from './aiAdvisor.js';
import {
  createToken,
  getAuthSecret,
  hashPassword,
  normalizePhone,
  requireAdmin,
  requireAuth,
  sanitizeUser,
  verifyPassword,
} from './auth.js';

function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function getProfileBundle(db, profileId, month) {
  const profile = db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId);
  if (!profile) return null;

  const targetMonth = /^\d{4}-\d{2}$/.test(String(month || ''))
    ? String(month)
    : formatYearMonth();

  const fixedExpenses = db
    .prepare('SELECT * FROM fixed_expenses WHERE profile_id = ? ORDER BY monthly_amount DESC, id ASC')
    .all(profileId);

  const dailyEntries = db
    .prepare(
      'SELECT * FROM daily_entries WHERE profile_id = ? AND entry_date LIKE ? ORDER BY entry_date DESC, id DESC'
    )
    .all(profileId, `${targetMonth}-%`);

  const summary = computeProfileAnalytics({
    profile,
    fixedExpenses,
    dailyEntries,
    targetMonth,
  });

  const chatHistory = db
    .prepare('SELECT id, role, content, created_at FROM ai_messages WHERE profile_id = ? ORDER BY id ASC LIMIT 50')
    .all(profileId);

  return {
    summary,
    entries: dailyEntries,
    chatHistory,
    aiConfig: getPublicAIConfig(db),
  };
}

function checkProfileAccess(db, profileId, user) {
  const profile = db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId);
  if (!profile) return { status: 404, error: 'Profile not found.' };
  if (profile.user_id !== user.id && user.role !== 'admin') {
    return { status: 403, error: 'You do not have access to this profile.' };
  }
  return { profile };
}

export function createApp(db, options = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const authSecret = getAuthSecret(db);
  const authMiddleware = requireAuth(db);

  // Public Endpoints
  app.get('/api/health', (_req, res) => {
    const ai = getPublicAIConfig(db);
    res.json({ ok: true, ai: { isConfigured: ai.isConfigured, model: ai.model } });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      categories: getCategoriesMeta(),
      currentMonth: formatYearMonth(),
    });
  });

  // Authentication: Register & Login
  app.post('/api/auth/register', (req, res) => {
    const {
      name,
      phone,
      email = '',
      password,
      role_label = 'Personal Budget',
      income_mode = 'salaried',
      monthly_salary = 0,
      daily_income_target = 0,
      savings_goal_monthly = 0,
    } = req.body || {};

    const cleanName = String(name || '').trim();
    const cleanPhone = normalizePhone(phone);
    const cleanPassword = String(password || '');

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!cleanPhone || cleanPhone.length < 8 || cleanPhone.length > 15) {
      return res.status(400).json({ error: 'Please enter a valid mobile number (8–15 digits).' });
    }
    if (cleanPassword.length < 4) {
      return res.status(400).json({ error: 'Password / PIN must be at least 4 characters.' });
    }
    if (!['salaried', 'daily_gig'].includes(income_mode)) {
      return res.status(400).json({ error: 'Income mode must be salaried or daily_gig.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(cleanPhone);
    if (existing) {
      return res.status(409).json({ error: 'This mobile number is already registered. Please log in.' });
    }

    const userRes = db
      .prepare(
        `INSERT INTO users (name, phone, email, password_hash, role, is_active, last_login_at)
         VALUES (?, ?, ?, ?, 'user', 1, CURRENT_TIMESTAMP)`
      )
      .run(cleanName, cleanPhone, String(email || '').trim(), hashPassword(cleanPassword));

    const userId = Number(userRes.lastInsertRowid);
    const slug = `user-${userId}-${Date.now().toString(36)}`;

    // Create empty personal tracker profile for the user (zero dummy entries)
    db.prepare(
      `INSERT INTO profiles (user_id, slug, name, role_label, income_mode, monthly_salary, daily_income_target, savings_goal_monthly, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '')`
    ).run(
      userId,
      slug,
      cleanName,
      String(role_label || 'Personal Budget').trim(),
      income_mode,
      income_mode === 'salaried' ? Math.max(0, Number(monthly_salary) || 0) : 0,
      income_mode === 'daily_gig' ? Math.max(0, Number(daily_income_target) || 0) : 0,
      Math.max(0, Number(savings_goal_monthly) || 0)
    );

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const token = createToken(user, authSecret);
    res.status(201).json({
      token,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { phone, password, portal } = req.body || {};
    const cleanPhone = normalizePhone(phone);
    const cleanPassword = String(password || '');

    if (!cleanPhone || !cleanPassword) {
      return res.status(400).json({ error: 'Mobile number and password are required.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(cleanPhone);
    if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }
    if (Number(user.is_active) !== 1) {
      return res.status(403).json({ error: 'Your account is deactivated. Contact Admin.' });
    }
    if (portal === 'admin' && user.role !== 'admin') {
      return res.status(403).json({ error: 'This account does not have Admin privileges.' });
    }

    db.prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').run(user.id);
    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    const token = createToken(updatedUser, authSecret);
    res.json({
      token,
      user: sanitizeUser(updatedUser),
    });
  });

  app.get('/api/auth/me', authMiddleware, (req, res) => {
    res.json({ user: req.user });
  });

  // User Profiles (strictly isolated to req.user.id)
  app.get('/api/profiles', authMiddleware, (req, res) => {
    const profiles = db
      .prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY id ASC')
      .all(req.user.id);
    res.json({ profiles });
  });

  app.post('/api/profiles', authMiddleware, (req, res) => {
    const {
      name,
      role_label = 'Personal Budget',
      income_mode = 'salaried',
      monthly_salary = 0,
      daily_income_target = 0,
      savings_goal_monthly = 0,
      notes = '',
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Profile name is required.' });
    }
    if (!['salaried', 'daily_gig'].includes(income_mode)) {
      return res.status(400).json({ error: 'income_mode must be salaried or daily_gig.' });
    }

    const baseSlug =
      String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || 'profile';
    const slug = `${baseSlug}-${req.user.id}-${Date.now().toString(36)}`;

    const info = db
      .prepare(
        `INSERT INTO profiles (user_id, slug, name, role_label, income_mode, monthly_salary, daily_income_target, savings_goal_monthly, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        slug,
        String(name).trim(),
        String(role_label).trim() || 'Personal Budget',
        income_mode,
        income_mode === 'salaried' ? Math.max(0, Number(monthly_salary) || 0) : 0,
        income_mode === 'daily_gig' ? Math.max(0, Number(daily_income_target) || 0) : 0,
        Math.max(0, Number(savings_goal_monthly) || 0),
        String(notes || '')
      );

    const profile = db
      .prepare('SELECT * FROM profiles WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    res.status(201).json({ profile });
  });

  app.patch('/api/profiles/:id', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });
    const existing = access.profile;

    const body = req.body || {};
    const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
    const nextRole = body.role_label !== undefined ? String(body.role_label).trim() : existing.role_label;
    const nextMode =
      body.income_mode && ['salaried', 'daily_gig'].includes(body.income_mode)
        ? body.income_mode
        : existing.income_mode;
    const nextSalary =
      body.monthly_salary !== undefined
        ? Math.max(0, Number(body.monthly_salary) || 0)
        : existing.monthly_salary;
    const nextDailyTarget =
      body.daily_income_target !== undefined
        ? Math.max(0, Number(body.daily_income_target) || 0)
        : existing.daily_income_target;
    const nextSavingsGoal =
      body.savings_goal_monthly !== undefined
        ? Math.max(0, Number(body.savings_goal_monthly) || 0)
        : existing.savings_goal_monthly;
    const nextNotes = body.notes !== undefined ? String(body.notes) : existing.notes;

    if (!nextName) {
      return res.status(400).json({ error: 'Profile name cannot be empty.' });
    }

    db.prepare(
      `UPDATE profiles
       SET name = ?, role_label = ?, income_mode = ?, monthly_salary = ?, daily_income_target = ?, savings_goal_monthly = ?, notes = ?
       WHERE id = ?`
    ).run(
      nextName,
      nextRole,
      nextMode,
      nextSalary,
      nextDailyTarget,
      nextSavingsGoal,
      nextNotes,
      profileId
    );

    const updated = db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId);
    res.json({ profile: updated });
  });

  app.delete('/api/profiles/:id', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const count = db
      .prepare('SELECT COUNT(*) AS count FROM profiles WHERE user_id = ?')
      .get(access.profile.user_id).count;
    if (count <= 1) {
      return res.status(400).json({ error: 'Cannot delete your only profile.' });
    }

    db.prepare('DELETE FROM profiles WHERE id = ?').run(profileId);
    res.json({ deleted: true });
  });

  app.get('/api/profiles/:id/dashboard', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const bundle = getProfileBundle(db, profileId, req.query.month);
    const publicAi = getPublicAIConfig(db);
    if (req.user.role !== 'admin') {
      bundle.aiConfig = { isConfigured: publicAi.isConfigured, model: publicAi.model };
    }
    res.json(bundle);
  });

  // Fixed Expenses CRUD (owned profile checked)
  app.post('/api/profiles/:id/fixed-expenses', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const { title, category = 'other', monthly_amount, due_day = 5 } = req.body || {};
    const amt = Number(monthly_amount);
    if (!title || !String(title).trim() || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Valid title and positive monthly_amount are required.' });
    }

    const info = db
      .prepare(
        `INSERT INTO fixed_expenses (profile_id, title, category, monthly_amount, due_day, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(
        profileId,
        String(title).trim(),
        String(category || 'other'),
        amt,
        Math.min(28, Math.max(1, Number(due_day) || 5))
      );

    const created = db
      .prepare('SELECT * FROM fixed_expenses WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    res.status(201).json({ fixedExpense: created });
  });

  app.patch('/api/fixed-expenses/:expenseId', authMiddleware, (req, res) => {
    const expenseId = Number(req.params.expenseId);
    const existing = db.prepare('SELECT * FROM fixed_expenses WHERE id = ?').get(expenseId);
    if (!existing) return res.status(404).json({ error: 'Fixed expense not found.' });

    const access = checkProfileAccess(db, existing.profile_id, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const body = req.body || {};
    const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
    const nextCategory = body.category !== undefined ? String(body.category) : existing.category;
    const nextAmount =
      body.monthly_amount !== undefined ? Number(body.monthly_amount) : existing.monthly_amount;
    const nextDue =
      body.due_day !== undefined
        ? Math.min(28, Math.max(1, Number(body.due_day) || 5))
        : existing.due_day;
    const nextActive =
      body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

    if (!nextTitle || !Number.isFinite(nextAmount) || nextAmount <= 0) {
      return res.status(400).json({ error: 'Valid title and positive monthly_amount are required.' });
    }

    db.prepare(
      `UPDATE fixed_expenses
       SET title = ?, category = ?, monthly_amount = ?, due_day = ?, is_active = ?
       WHERE id = ?`
    ).run(nextTitle, nextCategory, nextAmount, nextDue, nextActive, expenseId);

    const updated = db.prepare('SELECT * FROM fixed_expenses WHERE id = ?').get(expenseId);
    res.json({ fixedExpense: updated });
  });

  app.delete('/api/fixed-expenses/:expenseId', authMiddleware, (req, res) => {
    const expenseId = Number(req.params.expenseId);
    const existing = db.prepare('SELECT * FROM fixed_expenses WHERE id = ?').get(expenseId);
    if (!existing) return res.status(404).json({ error: 'Fixed expense not found.' });

    const access = checkProfileAccess(db, existing.profile_id, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    db.prepare('DELETE FROM fixed_expenses WHERE id = ?').run(expenseId);
    res.json({ deleted: true });
  });

  // Daily Entries CRUD
  app.get('/api/profiles/:id/entries', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const targetMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
      ? String(req.query.month)
      : formatYearMonth();

    const entries = db
      .prepare(
        'SELECT * FROM daily_entries WHERE profile_id = ? AND entry_date LIKE ? ORDER BY entry_date DESC, id DESC'
      )
      .all(profileId, `${targetMonth}-%`);
    res.json({ entries });
  });

  app.post('/api/profiles/:id/entries', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const {
      entry_date,
      entry_type,
      entry_scope = 'daily',
      category,
      title,
      amount,
      notes = '',
    } = req.body || {};
    const numAmount = Number(amount);
    const cleanScope = entry_scope === 'one_time' ? 'one_time' : 'daily';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(entry_date || ''))) {
      return res.status(400).json({ error: 'entry_date must be YYYY-MM-DD.' });
    }
    if (!['income', 'expense'].includes(entry_type)) {
      return res.status(400).json({ error: 'entry_type must be income or expense.' });
    }
    if (!title || !String(title).trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Valid title and positive amount are required.' });
    }

    const info = db
      .prepare(
        `INSERT INTO daily_entries (profile_id, entry_date, entry_type, entry_scope, category, title, amount, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        profileId,
        String(entry_date),
        entry_type,
        cleanScope,
        String(category || (entry_type === 'income' ? 'side_income' : 'other')),
        String(title).trim(),
        numAmount,
        String(notes || '')
      );

    const created = db
      .prepare('SELECT * FROM daily_entries WHERE id = ?')
      .get(Number(info.lastInsertRowid));
    res.status(201).json({ entry: created });
  });

  app.patch('/api/entries/:entryId', authMiddleware, (req, res) => {
    const entryId = Number(req.params.entryId);
    const existing = db.prepare('SELECT * FROM daily_entries WHERE id = ?').get(entryId);
    if (!existing) return res.status(404).json({ error: 'Entry not found.' });

    const access = checkProfileAccess(db, existing.profile_id, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const body = req.body || {};
    const nextScope =
      body.entry_scope && ['daily', 'one_time'].includes(body.entry_scope)
        ? body.entry_scope
        : existing.entry_scope || 'daily';
    const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
    const nextAmount = body.amount !== undefined ? Number(body.amount) : existing.amount;
    const nextCategory = body.category !== undefined ? String(body.category) : existing.category;
    const nextDate =
      body.entry_date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.entry_date))
        ? String(body.entry_date)
        : existing.entry_date;
    const nextNotes = body.notes !== undefined ? String(body.notes) : existing.notes;

    if (!nextTitle || !Number.isFinite(nextAmount) || nextAmount <= 0) {
      return res.status(400).json({ error: 'Valid title and positive amount are required.' });
    }

    db.prepare(
      `UPDATE daily_entries
       SET entry_date = ?, entry_scope = ?, category = ?, title = ?, amount = ?, notes = ?
       WHERE id = ?`
    ).run(nextDate, nextScope, nextCategory, nextTitle, nextAmount, nextNotes, entryId);

    const updated = db.prepare('SELECT * FROM daily_entries WHERE id = ?').get(entryId);
    res.json({ entry: updated });
  });

  app.delete('/api/entries/:entryId', authMiddleware, (req, res) => {
    const entryId = Number(req.params.entryId);
    const existing = db.prepare('SELECT * FROM daily_entries WHERE id = ?').get(entryId);
    if (!existing) return res.status(404).json({ error: 'Entry not found.' });

    const access = checkProfileAccess(db, existing.profile_id, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    db.prepare('DELETE FROM daily_entries WHERE id = ?').run(entryId);
    res.json({ deleted: true });
  });

  // CSV Export
  app.get('/api/profiles/:id/export.csv', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const bundle = getProfileBundle(db, profileId, req.query.month);
    const rows = [
      ['Record Type', 'Frequency', 'Date / Due Day', 'Category', 'Title', 'Amount (INR)', 'Notes'],
      ...bundle.summary.fixedExpenses.map((f) => [
        f.is_active ? 'Fixed Monthly (Active)' : 'Fixed Monthly (Paused)',
        'Monthly Fixed',
        `Day ${f.due_day}`,
        f.category,
        f.title,
        f.monthly_amount,
        'Monthly commitment',
      ]),
      ...bundle.entries.map((e) => [
        e.entry_type === 'income' ? 'Income' : 'Expense',
        e.entry_scope === 'one_time' ? 'One-Time' : 'Daily Repeating',
        e.entry_date,
        e.category,
        e.title,
        e.amount,
        e.notes || '',
      ]),
    ];

    const csv = rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\r\n');
    const safeSlug = bundle.summary.profile.slug.replace(/[^a-z0-9-_]/gi, '_');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeSlug}-${bundle.summary.month}.csv"`
    );
    res.send(csv);
  });

  // AI Savings Brain
  app.post('/api/profiles/:id/ai/analyze', authMiddleware, async (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const bundle = getProfileBundle(db, profileId, req.query.month || req.body?.month);
    const language = String(req.query.language || req.body?.language || 'en_hi');
    const plan = await generateAutoSavingsPlan(db, bundle.summary, language);
    res.json({ plan });
  });

  app.post('/api/profiles/:id/ai/chat', authMiddleware, async (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    const { message, month, language = 'en_hi' } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const bundle = getProfileBundle(db, profileId, month);
    const cleanMessage = String(message).trim();
    const result = await askSavingsBrain(db, bundle.summary, cleanMessage, bundle.chatHistory, String(language));

    const insertMsg = db.prepare(
      'INSERT INTO ai_messages (profile_id, role, content) VALUES (?, ?, ?)'
    );
    insertMsg.run(profileId, 'user', cleanMessage);
    insertMsg.run(profileId, 'assistant', result.reply);

    const chatHistory = db
      .prepare('SELECT id, role, content, created_at FROM ai_messages WHERE profile_id = ? ORDER BY id ASC LIMIT 50')
      .all(profileId);

    res.json({
      reply: result.reply,
      source: result.source,
      model: result.model || null,
      fallbackReason: result.fallbackReason || '',
      chatHistory,
    });
  });

  app.delete('/api/profiles/:id/ai/chat', authMiddleware, (req, res) => {
    const profileId = Number(req.params.id);
    const access = checkProfileAccess(db, profileId, req.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    db.prepare('DELETE FROM ai_messages WHERE profile_id = ?').run(profileId);
    res.json({ cleared: true });
  });

  // Global OpenAI Key Management (Admin-only write; safe status read)
  app.get('/api/settings/ai', authMiddleware, (req, res) => {
    const cfg = getPublicAIConfig(db);
    if (req.user.role !== 'admin') {
      return res.json({ isConfigured: cfg.isConfigured, model: cfg.model });
    }
    res.json(cfg);
  });

  app.put('/api/settings/ai', authMiddleware, requireAdmin, (req, res) => {
    const { apiKey, projectId, model } = req.body || {};
    const upsert = db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    if (typeof apiKey === 'string' && apiKey.trim()) {
      upsert.run('openai_api_key', apiKey.trim());
    }
    if (typeof projectId === 'string') {
      upsert.run('openai_project_id', projectId.trim());
    }
    if (typeof model === 'string' && model.trim()) {
      upsert.run('openai_model', model.trim());
    }

    res.json(getPublicAIConfig(db));
  });

  // ================= ADMIN PANEL ENDPOINTS =================
  app.get('/api/admin/overview', authMiddleware, requireAdmin, (req, res) => {
    const targetMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
      ? String(req.query.month)
      : formatYearMonth();

    const allUsers = db.prepare('SELECT * FROM users ORDER BY role DESC, id DESC').all();
    const userRows = [];

    let totalCombinedIncome = 0;
    let totalCombinedOutflow = 0;
    let totalCombinedSurplus = 0;
    let usersInDeficit = 0;
    let salariedUsers = 0;
    let gigUsers = 0;

    for (const u of allUsers) {
      const profiles = db.prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY id ASC').all(u.id);
      const primaryProfile = profiles[0];
      let userIncome = 0;
      let userOutflow = 0;
      let userSurplus = 0;
      let userFixed = 0;
      let userVariable = 0;
      let criticalAlertsCount = 0;
      let alertsCount = 0;
      let entriesCount = 0;

      for (const p of profiles) {
        const bundle = getProfileBundle(db, p.id, targetMonth);
        userIncome += bundle.summary.projections.projectedMonthlyIncome;
        userOutflow += bundle.summary.projections.projectedMonthlyOutflow;
        userSurplus += bundle.summary.projections.projectedMonthlySurplus;
        userFixed += bundle.summary.expenses.totalFixedMonthly;
        userVariable += bundle.summary.expenses.loggedMonthlyVariable;
        alertsCount += bundle.summary.alerts.length;
        criticalAlertsCount += bundle.summary.alerts.filter((a) => a.severity === 'critical').length;
        entriesCount += bundle.entries.length;
      }

      if (u.role === 'user') {
        totalCombinedIncome += userIncome;
        totalCombinedOutflow += userOutflow;
        totalCombinedSurplus += userSurplus;
        if (userSurplus < 0 || criticalAlertsCount > 0) usersInDeficit += 1;
        if (primaryProfile?.income_mode === 'daily_gig') gigUsers += 1;
        else salariedUsers += 1;
      }

      userRows.push({
        ...sanitizeUser(u),
        profileCount: profiles.length,
        primaryProfile: primaryProfile
          ? {
              id: primaryProfile.id,
              role_label: primaryProfile.role_label,
              income_mode: primaryProfile.income_mode,
              monthly_salary: primaryProfile.monthly_salary,
              daily_income_target: primaryProfile.daily_income_target,
              savings_goal_monthly: primaryProfile.savings_goal_monthly,
            }
          : null,
        metrics: {
          projectedMonthlyIncome: Math.round(userIncome),
          projectedMonthlyOutflow: Math.round(userOutflow),
          projectedMonthlySurplus: Math.round(userSurplus),
          totalFixedMonthly: Math.round(userFixed),
          loggedMonthlyVariable: Math.round(userVariable),
          alertsCount,
          criticalAlertsCount,
          entriesCount,
        },
      });
    }

    const regularUsers = allUsers.filter((u) => u.role === 'user');

    res.json({
      month: targetMonth,
      stats: {
        totalUsers: regularUsers.length,
        activeUsers: regularUsers.filter((u) => Number(u.is_active) === 1).length,
        salariedUsers,
        gigUsers,
        usersInDeficit,
        totalCombinedIncome: Math.round(totalCombinedIncome),
        totalCombinedOutflow: Math.round(totalCombinedOutflow),
        totalCombinedSurplus: Math.round(totalCombinedSurplus),
      },
      users: userRows,
    });
  });

  app.get('/api/admin/users/:userId', authMiddleware, requireAdmin, (req, res) => {
    const userId = Number(req.params.userId);
    const targetMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
      ? String(req.query.month)
      : formatYearMonth();

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const profiles = db.prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY id ASC').all(userId);
    const profileBundles = profiles.map((p) => getProfileBundle(db, p.id, targetMonth));

    res.json({
      user: sanitizeUser(user),
      month: targetMonth,
      profiles: profileBundles,
    });
  });

  app.patch('/api/admin/users/:userId', authMiddleware, requireAdmin, (req, res) => {
    const userId = Number(req.params.userId);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const { is_active, newPassword, name } = req.body || {};

    if (user.id === req.user.id && is_active === false) {
      return res.status(400).json({ error: 'Admin cannot deactivate their own account.' });
    }

    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : user.is_active;
    const nextName = name !== undefined && String(name).trim() ? String(name).trim() : user.name;
    const nextHash =
      newPassword && String(newPassword).length >= 4
        ? hashPassword(String(newPassword))
        : user.password_hash;

    db.prepare('UPDATE users SET name = ?, is_active = ?, password_hash = ? WHERE id = ?').run(
      nextName,
      nextActive,
      nextHash,
      userId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    res.json({ user: sanitizeUser(updated) });
  });

  app.delete('/api/admin/users/:userId', authMiddleware, requireAdmin, (req, res) => {
    const userId = Number(req.params.userId);
    if (userId === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete the currently logged-in admin account.' });
    }
    const result = db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    if (result.changes === 0) return res.status(404).json({ error: 'User not found.' });
    res.json({ deleted: true });
  });

  // Serve built React app if present
  const distDir = options.distDir || path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
