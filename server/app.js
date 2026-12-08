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

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function getProfileBundle(store, profileId, month) {
  const profile = await store.getProfileById(profileId);
  if (!profile) return null;

  const targetMonth = /^\d{4}-\d{2}$/.test(String(month || ''))
    ? String(month)
    : formatYearMonth();

  const [fixedExpenses, dailyEntries, chatHistory, aiConfig] = await Promise.all([
    store.listFixedExpenses(profile.id),
    store.listDailyEntries(profile.id, targetMonth),
    store.listAiMessages(profile.id, 50),
    getPublicAIConfig(store),
  ]);

  const summary = computeProfileAnalytics({
    profile,
    fixedExpenses,
    dailyEntries,
    targetMonth,
  });

  return {
    summary,
    entries: dailyEntries,
    chatHistory,
    aiConfig,
  };
}

async function checkProfileAccess(store, profileId, user) {
  const profile = await store.getProfileById(profileId);
  if (!profile) return { status: 404, error: 'Profile not found.' };
  if (String(profile.user_id) !== String(user.id) && user.role !== 'admin') {
    return { status: 403, error: 'You do not have access to this profile.' };
  }
  return { profile };
}

export async function createApp(store, options = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const authSecret = await getAuthSecret(store);
  const authMiddleware = requireAuth(store, authSecret);

  // Public Endpoints
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      const ai = await getPublicAIConfig(store);
      res.json({
        ok: true,
        storage: store.kind,
        ai: { isConfigured: ai.isConfigured, model: ai.model },
      });
    })
  );

  app.get('/api/meta', (_req, res) => {
    res.json({
      categories: getCategoriesMeta(),
      currentMonth: formatYearMonth(),
      storage: store.kind,
    });
  });

  // Authentication: Register, Login & Self-Account Deletion
  app.post(
    '/api/auth/register',
    asyncHandler(async (req, res) => {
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

      const existing = await store.getUserByPhone(cleanPhone);
      if (existing) {
        return res
          .status(409)
          .json({ error: 'This mobile number is already registered. Please log in.' });
      }

      const user = await store.createUser({
        name: cleanName,
        phone: cleanPhone,
        email: String(email || '').trim(),
        password_hash: hashPassword(cleanPassword),
        role: 'user',
        is_active: 1,
        last_login_at: new Date().toISOString(),
      });

      const slug = `user-${String(user.id).slice(0, 8)}-${Date.now().toString(36)}`;
      await store.createProfile(user.id, {
        slug,
        name: cleanName,
        role_label: String(role_label || 'Personal Budget').trim(),
        income_mode,
        monthly_salary: income_mode === 'salaried' ? Math.max(0, Number(monthly_salary) || 0) : 0,
        daily_income_target:
          income_mode === 'daily_gig' ? Math.max(0, Number(daily_income_target) || 0) : 0,
        savings_goal_monthly: Math.max(0, Number(savings_goal_monthly) || 0),
        notes: '',
      });

      const token = createToken(user, authSecret);
      res.status(201).json({
        token,
        user: sanitizeUser(user),
      });
    })
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const { phone, password, portal } = req.body || {};
      const cleanPhone = normalizePhone(phone);
      const cleanPassword = String(password || '');

      if (!cleanPhone || !cleanPassword) {
        return res.status(400).json({ error: 'Mobile number and password are required.' });
      }

      const user = await store.getUserByPhone(cleanPhone);
      if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
        return res.status(401).json({ error: 'Invalid mobile number or password.' });
      }
      if (Number(user.is_active) !== 1) {
        return res.status(403).json({ error: 'Your account is deactivated. Contact Admin.' });
      }
      if (portal === 'admin' && user.role !== 'admin') {
        return res.status(403).json({ error: 'This account does not have Admin privileges.' });
      }

      const updatedUser = await store.updateUser(user.id, {
        last_login_at: new Date().toISOString(),
      });
      const token = createToken(updatedUser, authSecret);
      res.json({
        token,
        user: sanitizeUser(updatedUser),
      });
    })
  );

  app.get('/api/auth/me', authMiddleware, (req, res) => {
    res.json({ user: req.user });
  });

  // Self-Delete Account (available to both regular users AND admins)
  app.delete(
    '/api/auth/me',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const { password } = req.body || {};
      if (!password || !String(password)) {
        return res
          .status(400)
          .json({ error: 'Please enter your current password to confirm account deletion.' });
      }

      const user = await store.getUserById(req.user.id);
      if (!user || !verifyPassword(String(password), user.password_hash)) {
        return res.status(401).json({ error: 'Incorrect password. Account was not deleted.' });
      }

      await store.deleteUser(user.id);
      res.json({ deleted: true });
    })
  );

  // User Profiles (isolated per user)
  app.get(
    '/api/profiles',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const profiles = await store.listProfilesByUser(req.user.id);
      res.json({ profiles });
    })
  );

  app.post(
    '/api/profiles',
    authMiddleware,
    asyncHandler(async (req, res) => {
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
      const slug = `${baseSlug}-${String(req.user.id).slice(0, 8)}-${Date.now().toString(36)}`;

      const profile = await store.createProfile(req.user.id, {
        slug,
        name: String(name).trim(),
        role_label: String(role_label).trim() || 'Personal Budget',
        income_mode,
        monthly_salary: income_mode === 'salaried' ? Math.max(0, Number(monthly_salary) || 0) : 0,
        daily_income_target:
          income_mode === 'daily_gig' ? Math.max(0, Number(daily_income_target) || 0) : 0,
        savings_goal_monthly: Math.max(0, Number(savings_goal_monthly) || 0),
        notes: String(notes || ''),
      });

      res.status(201).json({ profile });
    })
  );

  app.patch(
    '/api/profiles/:id',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });
      const existing = access.profile;

      const body = req.body || {};
      const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
      if (!nextName) {
        return res.status(400).json({ error: 'Profile name cannot be empty.' });
      }

      const updated = await store.updateProfile(existing.id, {
        name: nextName,
        role_label:
          body.role_label !== undefined ? String(body.role_label).trim() : existing.role_label,
        income_mode:
          body.income_mode && ['salaried', 'daily_gig'].includes(body.income_mode)
            ? body.income_mode
            : existing.income_mode,
        monthly_salary:
          body.monthly_salary !== undefined
            ? Math.max(0, Number(body.monthly_salary) || 0)
            : existing.monthly_salary,
        daily_income_target:
          body.daily_income_target !== undefined
            ? Math.max(0, Number(body.daily_income_target) || 0)
            : existing.daily_income_target,
        savings_goal_monthly:
          body.savings_goal_monthly !== undefined
            ? Math.max(0, Number(body.savings_goal_monthly) || 0)
            : existing.savings_goal_monthly,
        notes: body.notes !== undefined ? String(body.notes) : existing.notes,
      });

      res.json({ profile: updated });
    })
  );

  app.delete(
    '/api/profiles/:id',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const count = await store.countProfilesByUser(access.profile.user_id);
      if (count <= 1) {
        return res.status(400).json({ error: 'Cannot delete your only profile.' });
      }

      await store.deleteProfile(access.profile.id);
      res.json({ deleted: true });
    })
  );

  app.get(
    '/api/profiles/:id/dashboard',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const bundle = await getProfileBundle(store, access.profile.id, req.query.month);
      if (req.user.role !== 'admin') {
        bundle.aiConfig = {
          isConfigured: bundle.aiConfig.isConfigured,
          model: bundle.aiConfig.model,
        };
      }
      res.json(bundle);
    })
  );

  // Fixed Expenses CRUD
  app.post(
    '/api/profiles/:id/fixed-expenses',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const { title, category = 'other', monthly_amount, due_day = 5 } = req.body || {};
      const amt = Number(monthly_amount);
      if (!title || !String(title).trim() || !Number.isFinite(amt) || amt <= 0) {
        return res.status(400).json({ error: 'Valid title and positive monthly_amount are required.' });
      }

      const created = await store.createFixedExpense(access.profile.id, {
        title: String(title).trim(),
        category: String(category || 'other'),
        monthly_amount: amt,
        due_day: Math.min(28, Math.max(1, Number(due_day) || 5)),
      });
      res.status(201).json({ fixedExpense: created });
    })
  );

  app.patch(
    '/api/fixed-expenses/:expenseId',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const existing = await store.getFixedExpenseById(req.params.expenseId);
      if (!existing) return res.status(404).json({ error: 'Fixed expense not found.' });

      const access = await checkProfileAccess(store, existing.profile_id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const body = req.body || {};
      const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
      const nextAmount =
        body.monthly_amount !== undefined ? Number(body.monthly_amount) : existing.monthly_amount;
      if (!nextTitle || !Number.isFinite(nextAmount) || nextAmount <= 0) {
        return res.status(400).json({ error: 'Valid title and positive monthly_amount are required.' });
      }

      const updated = await store.updateFixedExpense(existing.id, {
        title: nextTitle,
        category: body.category !== undefined ? String(body.category) : existing.category,
        monthly_amount: nextAmount,
        due_day:
          body.due_day !== undefined
            ? Math.min(28, Math.max(1, Number(body.due_day) || 5))
            : existing.due_day,
        is_active: body.is_active !== undefined ? Boolean(body.is_active) : Boolean(existing.is_active),
      });
      res.json({ fixedExpense: updated });
    })
  );

  app.delete(
    '/api/fixed-expenses/:expenseId',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const existing = await store.getFixedExpenseById(req.params.expenseId);
      if (!existing) return res.status(404).json({ error: 'Fixed expense not found.' });

      const access = await checkProfileAccess(store, existing.profile_id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      await store.deleteFixedExpense(existing.id);
      res.json({ deleted: true });
    })
  );

  // Daily Entries CRUD
  app.get(
    '/api/profiles/:id/entries',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const targetMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
        ? String(req.query.month)
        : formatYearMonth();

      const entries = await store.listDailyEntries(access.profile.id, targetMonth);
      res.json({ entries });
    })
  );

  app.post(
    '/api/profiles/:id/entries',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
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

      const created = await store.createDailyEntry(access.profile.id, {
        entry_date: String(entry_date),
        entry_type,
        entry_scope: cleanScope,
        category: String(category || (entry_type === 'income' ? 'side_income' : 'other')),
        title: String(title).trim(),
        amount: numAmount,
        notes: String(notes || ''),
      });
      res.status(201).json({ entry: created });
    })
  );

  app.patch(
    '/api/entries/:entryId',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const existing = await store.getDailyEntryById(req.params.entryId);
      if (!existing) return res.status(404).json({ error: 'Entry not found.' });

      const access = await checkProfileAccess(store, existing.profile_id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const body = req.body || {};
      const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
      const nextAmount = body.amount !== undefined ? Number(body.amount) : existing.amount;
      if (!nextTitle || !Number.isFinite(nextAmount) || nextAmount <= 0) {
        return res.status(400).json({ error: 'Valid title and positive amount are required.' });
      }

      const updated = await store.updateDailyEntry(existing.id, {
        entry_date:
          body.entry_date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.entry_date))
            ? String(body.entry_date)
            : existing.entry_date,
        entry_scope:
          body.entry_scope && ['daily', 'one_time'].includes(body.entry_scope)
            ? body.entry_scope
            : existing.entry_scope || 'daily',
        category: body.category !== undefined ? String(body.category) : existing.category,
        title: nextTitle,
        amount: nextAmount,
        notes: body.notes !== undefined ? String(body.notes) : existing.notes,
      });
      res.json({ entry: updated });
    })
  );

  app.delete(
    '/api/entries/:entryId',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const existing = await store.getDailyEntryById(req.params.entryId);
      if (!existing) return res.status(404).json({ error: 'Entry not found.' });

      const access = await checkProfileAccess(store, existing.profile_id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      await store.deleteDailyEntry(existing.id);
      res.json({ deleted: true });
    })
  );

  // CSV Export
  app.get(
    '/api/profiles/:id/export.csv',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const bundle = await getProfileBundle(store, access.profile.id, req.query.month);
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
    })
  );

  // AI Savings Brain
  app.post(
    '/api/profiles/:id/ai/analyze',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const bundle = await getProfileBundle(
        store,
        access.profile.id,
        req.query.month || req.body?.month
      );
      const language = String(req.query.language || req.body?.language || 'en_hi');
      const plan = await generateAutoSavingsPlan(store, bundle.summary, language);
      res.json({ plan });
    })
  );

  app.post(
    '/api/profiles/:id/ai/chat',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      const { message, month, language = 'en_hi' } = req.body || {};
      if (!message || !String(message).trim()) {
        return res.status(400).json({ error: 'Message cannot be empty.' });
      }

      const bundle = await getProfileBundle(store, access.profile.id, month);
      const cleanMessage = String(message).trim();
      const result = await askSavingsBrain(
        store,
        bundle.summary,
        cleanMessage,
        bundle.chatHistory,
        String(language)
      );

      await store.addAiMessage(access.profile.id, 'user', cleanMessage);
      await store.addAiMessage(access.profile.id, 'assistant', result.reply);

      const chatHistory = await store.listAiMessages(access.profile.id, 50);
      res.json({
        reply: result.reply,
        source: result.source,
        model: result.model || null,
        fallbackReason: result.fallbackReason || '',
        chatHistory,
      });
    })
  );

  app.delete(
    '/api/profiles/:id/ai/chat',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const access = await checkProfileAccess(store, req.params.id, req.user);
      if (access.error) return res.status(access.status).json({ error: access.error });

      await store.clearAiMessages(access.profile.id);
      res.json({ cleared: true });
    })
  );

  // Global OpenAI Key Management
  app.get(
    '/api/settings/ai',
    authMiddleware,
    asyncHandler(async (req, res) => {
      const cfg = await getPublicAIConfig(store);
      if (req.user.role !== 'admin') {
        return res.json({ isConfigured: cfg.isConfigured, model: cfg.model });
      }
      res.json(cfg);
    })
  );

  app.put(
    '/api/settings/ai',
    authMiddleware,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const { apiKey, projectId, model } = req.body || {};
      if (typeof apiKey === 'string' && apiKey.trim()) {
        await store.setSetting('openai_api_key', apiKey.trim());
      }
      if (typeof projectId === 'string') {
        await store.setSetting('openai_project_id', projectId.trim());
      }
      if (typeof model === 'string' && model.trim()) {
        await store.setSetting('openai_model', model.trim());
      }
      res.json(await getPublicAIConfig(store));
    })
  );

  // ================= ADMIN PANEL ENDPOINTS =================
  app.get(
    '/api/admin/overview',
    authMiddleware,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const targetMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
        ? String(req.query.month)
        : formatYearMonth();

      const allUsers = await store.listUsers();
      const userRows = [];

      let totalCombinedIncome = 0;
      let totalCombinedOutflow = 0;
      let totalCombinedSurplus = 0;
      let usersInDeficit = 0;
      let salariedUsers = 0;
      let gigUsers = 0;

      for (const u of allUsers) {
        const profiles = await store.listProfilesByUser(u.id);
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
          const bundle = await getProfileBundle(store, p.id, targetMonth);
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
                id: String(primaryProfile.id),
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
        storage: store.kind,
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
    })
  );

  app.get(
    '/api/admin/users/:userId',
    authMiddleware,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const targetMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
        ? String(req.query.month)
        : formatYearMonth();

      const user = await store.getUserById(req.params.userId);
      if (!user) return res.status(404).json({ error: 'User not found.' });

      const profiles = await store.listProfilesByUser(user.id);
      const profileBundles = await Promise.all(
        profiles.map((p) => getProfileBundle(store, p.id, targetMonth))
      );

      res.json({
        user: sanitizeUser(user),
        month: targetMonth,
        profiles: profileBundles,
      });
    })
  );

  app.patch(
    '/api/admin/users/:userId',
    authMiddleware,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const user = await store.getUserById(req.params.userId);
      if (!user) return res.status(404).json({ error: 'User not found.' });

      const { is_active, newPassword, name } = req.body || {};
      if (String(user.id) === String(req.user.id) && is_active === false) {
        return res.status(400).json({ error: 'Admin cannot deactivate their own account.' });
      }

      const patch = {};
      if (is_active !== undefined) patch.is_active = is_active ? 1 : 0;
      if (name !== undefined && String(name).trim()) patch.name = String(name).trim();
      if (newPassword && String(newPassword).length >= 4) {
        patch.password_hash = hashPassword(String(newPassword));
      }

      const updated = await store.updateUser(user.id, patch);
      res.json({ user: sanitizeUser(updated) });
    })
  );

  app.delete(
    '/api/admin/users/:userId',
    authMiddleware,
    requireAdmin,
    asyncHandler(async (req, res) => {
      if (String(req.params.userId) === String(req.user.id)) {
        return res.status(400).json({ error: 'Use Delete My Account to delete your own account.' });
      }
      const deleted = await store.deleteUser(req.params.userId);
      if (!deleted) return res.status(404).json({ error: 'User not found.' });
      res.json({ deleted: true });
    })
  );

  // Serve built React app if present
  const distDir = options.distDir || path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
