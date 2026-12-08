import crypto from 'node:crypto';
import { MongoClient } from 'mongodb';
import { initDatabase, ensureAdminAccount } from './db.js';
import { hashPassword, normalizePhone } from './auth.js';

function mapSqliteUser(row) {
  if (!row) return null;
  return { ...row, id: String(row.id), is_active: Number(row.is_active) === 1 ? 1 : 0 };
}

function mapSqliteProfile(row) {
  if (!row) return null;
  return { ...row, id: String(row.id), user_id: String(row.user_id) };
}

function mapSqliteFixed(row) {
  if (!row) return null;
  return { ...row, id: String(row.id), profile_id: String(row.profile_id) };
}

function mapSqliteEntry(row) {
  if (!row) return null;
  return { ...row, id: String(row.id), profile_id: String(row.profile_id) };
}

function mapSqliteMsg(row) {
  if (!row) return null;
  return { ...row, id: String(row.id), profile_id: String(row.profile_id) };
}

function toIntId(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

class SqliteStore {
  constructor(dbPath) {
    this.kind = 'sqlite';
    this.db = initDatabase(dbPath);
  }

  async close() {
    this.db.close();
  }

  async getSetting(key) {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : '';
  }

  async setSetting(key, value) {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, String(value ?? ''));
  }

  async getUserById(id) {
    const numId = toIntId(id);
    if (!numId) return null;
    return mapSqliteUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(numId));
  }

  async getUserByPhone(phone) {
    return mapSqliteUser(this.db.prepare('SELECT * FROM users WHERE phone = ?').get(phone));
  }

  async listUsers() {
    return this.db
      .prepare('SELECT * FROM users ORDER BY role DESC, id DESC')
      .all()
      .map(mapSqliteUser);
  }

  async createUser({ name, phone, email = '', password_hash, role = 'user', is_active = 1, last_login_at = '' }) {
    const res = this.db
      .prepare(
        `INSERT INTO users (name, phone, email, password_hash, role, is_active, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(name, phone, email, password_hash, role, is_active ? 1 : 0, last_login_at);
    return this.getUserById(Number(res.lastInsertRowid));
  }

  async updateUser(id, patch) {
    const existing = await this.getUserById(id);
    if (!existing) return null;
    const next = {
      name: patch.name !== undefined ? patch.name : existing.name,
      is_active: patch.is_active !== undefined ? (patch.is_active ? 1 : 0) : existing.is_active,
      password_hash: patch.password_hash !== undefined ? patch.password_hash : existing.password_hash,
      last_login_at: patch.last_login_at !== undefined ? patch.last_login_at : existing.last_login_at,
    };
    this.db
      .prepare('UPDATE users SET name = ?, is_active = ?, password_hash = ?, last_login_at = ? WHERE id = ?')
      .run(next.name, next.is_active, next.password_hash, next.last_login_at, Number(existing.id));
    return this.getUserById(existing.id);
  }

  async deleteUser(id) {
    const numId = toIntId(id);
    if (!numId) return false;
    const res = this.db.prepare('DELETE FROM users WHERE id = ?').run(numId);
    return res.changes > 0;
  }

  async listProfilesByUser(userId) {
    const numId = toIntId(userId);
    if (!numId) return [];
    return this.db
      .prepare('SELECT * FROM profiles WHERE user_id = ? ORDER BY id ASC')
      .all(numId)
      .map(mapSqliteProfile);
  }

  async getProfileById(id) {
    const numId = toIntId(id);
    if (!numId) return null;
    return mapSqliteProfile(this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(numId));
  }

  async countProfilesByUser(userId) {
    const numId = toIntId(userId);
    if (!numId) return 0;
    return this.db.prepare('SELECT COUNT(*) AS count FROM profiles WHERE user_id = ?').get(numId).count;
  }

  async createProfile(userId, fields) {
    const res = this.db
      .prepare(
        `INSERT INTO profiles (user_id, slug, name, role_label, income_mode, monthly_salary, daily_income_target, savings_goal_monthly, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(userId),
        fields.slug,
        fields.name,
        fields.role_label,
        fields.income_mode,
        fields.monthly_salary,
        fields.daily_income_target,
        fields.savings_goal_monthly,
        fields.notes || ''
      );
    return this.getProfileById(Number(res.lastInsertRowid));
  }

  async updateProfile(id, patch) {
    const existing = await this.getProfileById(id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE profiles
         SET name = ?, role_label = ?, income_mode = ?, monthly_salary = ?, daily_income_target = ?, savings_goal_monthly = ?, notes = ?
         WHERE id = ?`
      )
      .run(
        patch.name,
        patch.role_label,
        patch.income_mode,
        patch.monthly_salary,
        patch.daily_income_target,
        patch.savings_goal_monthly,
        patch.notes,
        Number(existing.id)
      );
    return this.getProfileById(existing.id);
  }

  async deleteProfile(id) {
    const numId = toIntId(id);
    if (!numId) return false;
    const res = this.db.prepare('DELETE FROM profiles WHERE id = ?').run(numId);
    return res.changes > 0;
  }

  async listFixedExpenses(profileId) {
    const numId = toIntId(profileId);
    if (!numId) return [];
    return this.db
      .prepare('SELECT * FROM fixed_expenses WHERE profile_id = ? ORDER BY monthly_amount DESC, id ASC')
      .all(numId)
      .map(mapSqliteFixed);
  }

  async getFixedExpenseById(id) {
    const numId = toIntId(id);
    if (!numId) return null;
    return mapSqliteFixed(this.db.prepare('SELECT * FROM fixed_expenses WHERE id = ?').get(numId));
  }

  async createFixedExpense(profileId, fields) {
    const res = this.db
      .prepare(
        `INSERT INTO fixed_expenses (profile_id, title, category, monthly_amount, due_day, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      )
      .run(Number(profileId), fields.title, fields.category, fields.monthly_amount, fields.due_day);
    return this.getFixedExpenseById(Number(res.lastInsertRowid));
  }

  async updateFixedExpense(id, patch) {
    const existing = await this.getFixedExpenseById(id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE fixed_expenses SET title = ?, category = ?, monthly_amount = ?, due_day = ?, is_active = ? WHERE id = ?`
      )
      .run(
        patch.title,
        patch.category,
        patch.monthly_amount,
        patch.due_day,
        patch.is_active ? 1 : 0,
        Number(existing.id)
      );
    return this.getFixedExpenseById(existing.id);
  }

  async deleteFixedExpense(id) {
    const numId = toIntId(id);
    if (!numId) return false;
    const res = this.db.prepare('DELETE FROM fixed_expenses WHERE id = ?').run(numId);
    return res.changes > 0;
  }

  async listDailyEntries(profileId, targetMonth) {
    const numId = toIntId(profileId);
    if (!numId) return [];
    return this.db
      .prepare(
        'SELECT * FROM daily_entries WHERE profile_id = ? AND entry_date LIKE ? ORDER BY entry_date DESC, id DESC'
      )
      .all(numId, `${targetMonth}-%`)
      .map(mapSqliteEntry);
  }

  async getDailyEntryById(id) {
    const numId = toIntId(id);
    if (!numId) return null;
    return mapSqliteEntry(this.db.prepare('SELECT * FROM daily_entries WHERE id = ?').get(numId));
  }

  async createDailyEntry(profileId, fields) {
    const res = this.db
      .prepare(
        `INSERT INTO daily_entries (profile_id, entry_date, entry_type, entry_scope, category, title, amount, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(profileId),
        fields.entry_date,
        fields.entry_type,
        fields.entry_scope,
        fields.category,
        fields.title,
        fields.amount,
        fields.notes || ''
      );
    return this.getDailyEntryById(Number(res.lastInsertRowid));
  }

  async updateDailyEntry(id, patch) {
    const existing = await this.getDailyEntryById(id);
    if (!existing) return null;
    this.db
      .prepare(
        `UPDATE daily_entries SET entry_date = ?, entry_scope = ?, category = ?, title = ?, amount = ?, notes = ? WHERE id = ?`
      )
      .run(
        patch.entry_date,
        patch.entry_scope,
        patch.category,
        patch.title,
        patch.amount,
        patch.notes,
        Number(existing.id)
      );
    return this.getDailyEntryById(existing.id);
  }

  async deleteDailyEntry(id) {
    const numId = toIntId(id);
    if (!numId) return false;
    const res = this.db.prepare('DELETE FROM daily_entries WHERE id = ?').run(numId);
    return res.changes > 0;
  }

  async listAiMessages(profileId, limit = 50) {
    const numId = toIntId(profileId);
    if (!numId) return [];
    return this.db
      .prepare('SELECT id, profile_id, role, content, created_at FROM ai_messages WHERE profile_id = ? ORDER BY id ASC LIMIT ?')
      .all(numId, limit)
      .map(mapSqliteMsg);
  }

  async addAiMessage(profileId, role, content) {
    this.db
      .prepare('INSERT INTO ai_messages (profile_id, role, content) VALUES (?, ?, ?)')
      .run(Number(profileId), role, content);
  }

  async clearAiMessages(profileId) {
    const numId = toIntId(profileId);
    if (!numId) return;
    this.db.prepare('DELETE FROM ai_messages WHERE profile_id = ?').run(numId);
  }

  async getDiagnosticsCount() {
    return {
      fixedExpenses: this.db.prepare('SELECT COUNT(*) AS c FROM fixed_expenses').get().c,
      dailyEntries: this.db.prepare('SELECT COUNT(*) AS c FROM daily_entries').get().c,
      regularUsers: this.db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'user'").get().c,
    };
  }
}

function stripMongoId(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return rest;
}

class MongoStore {
  constructor(client, db) {
    this.kind = 'mongodb';
    this.client = client;
    this.db = db;
    this.users = db.collection('users');
    this.profiles = db.collection('profiles');
    this.fixedExpenses = db.collection('fixed_expenses');
    this.dailyEntries = db.collection('daily_entries');
    this.aiMessages = db.collection('ai_messages');
    this.settings = db.collection('settings');
  }

  async init() {
    await Promise.all([
      this.users.createIndex({ id: 1 }, { unique: true }),
      this.users.createIndex({ phone: 1 }, { unique: true }),
      this.profiles.createIndex({ id: 1 }, { unique: true }),
      this.profiles.createIndex({ user_id: 1 }),
      this.fixedExpenses.createIndex({ id: 1 }, { unique: true }),
      this.fixedExpenses.createIndex({ profile_id: 1 }),
      this.dailyEntries.createIndex({ id: 1 }, { unique: true }),
      this.dailyEntries.createIndex({ profile_id: 1, entry_date: -1 }),
      this.aiMessages.createIndex({ id: 1 }, { unique: true }),
      this.aiMessages.createIndex({ profile_id: 1, created_at: 1 }),
      this.settings.createIndex({ key: 1 }, { unique: true }),
    ]);

    const existingAdmin = await this.users.findOne({ role: 'admin' });
    if (!existingAdmin) {
      const adminName = (process.env.ADMIN_NAME || 'Platform Admin').trim();
      const adminPhone = normalizePhone(process.env.ADMIN_PHONE || '9999999999') || '9999999999';
      const adminPassword = String(process.env.ADMIN_PASSWORD || 'Admin@1234');

      const adminUser = await this.createUser({
        name: adminName,
        phone: adminPhone,
        email: '',
        password_hash: hashPassword(adminPassword),
        role: 'admin',
        is_active: 1,
      });

      await this.createProfile(adminUser.id, {
        slug: `admin-personal-${adminUser.id.slice(0, 8)}`,
        name: `${adminName} (Personal)`,
        role_label: 'Administrator Personal',
        income_mode: 'salaried',
        monthly_salary: 0,
        daily_income_target: 0,
        savings_goal_monthly: 0,
        notes: 'Clean personal tracker for admin',
      });
    }
  }

  async close() {
    await this.client.close();
  }

  async getSetting(key) {
    const doc = await this.settings.findOne({ key });
    return doc ? doc.value : '';
  }

  async setSetting(key, value) {
    await this.settings.updateOne(
      { key },
      { $set: { key, value: String(value ?? '') } },
      { upsert: true }
    );
  }

  async getUserById(id) {
    return stripMongoId(await this.users.findOne({ id: String(id) }));
  }

  async getUserByPhone(phone) {
    return stripMongoId(await this.users.findOne({ phone }));
  }

  async listUsers() {
    const docs = await this.users.find({}).sort({ role: 1, created_at: -1 }).toArray();
    return docs.map(stripMongoId);
  }

  async createUser({ name, phone, email = '', password_hash, role = 'user', is_active = 1, last_login_at = '' }) {
    const doc = {
      id: crypto.randomUUID(),
      name,
      phone,
      email,
      password_hash,
      role,
      is_active: is_active ? 1 : 0,
      created_at: new Date().toISOString(),
      last_login_at,
    };
    await this.users.insertOne(doc);
    return stripMongoId(doc);
  }

  async updateUser(id, patch) {
    const existing = await this.getUserById(id);
    if (!existing) return null;
    const updateFields = {};
    if (patch.name !== undefined) updateFields.name = patch.name;
    if (patch.is_active !== undefined) updateFields.is_active = patch.is_active ? 1 : 0;
    if (patch.password_hash !== undefined) updateFields.password_hash = patch.password_hash;
    if (patch.last_login_at !== undefined) updateFields.last_login_at = patch.last_login_at;
    await this.users.updateOne({ id: String(id) }, { $set: updateFields });
    return this.getUserById(id);
  }

  async deleteUser(id) {
    const profiles = await this.listProfilesByUser(id);
    const profileIds = profiles.map((p) => p.id);
    if (profileIds.length > 0) {
      await Promise.all([
        this.fixedExpenses.deleteMany({ profile_id: { $in: profileIds } }),
        this.dailyEntries.deleteMany({ profile_id: { $in: profileIds } }),
        this.aiMessages.deleteMany({ profile_id: { $in: profileIds } }),
        this.profiles.deleteMany({ user_id: String(id) }),
      ]);
    }
    const res = await this.users.deleteOne({ id: String(id) });
    return res.deletedCount > 0;
  }

  async listProfilesByUser(userId) {
    const docs = await this.profiles.find({ user_id: String(userId) }).sort({ created_at: 1 }).toArray();
    return docs.map(stripMongoId);
  }

  async getProfileById(id) {
    return stripMongoId(await this.profiles.findOne({ id: String(id) }));
  }

  async countProfilesByUser(userId) {
    return this.profiles.countDocuments({ user_id: String(userId) });
  }

  async createProfile(userId, fields) {
    const doc = {
      id: crypto.randomUUID(),
      user_id: String(userId),
      slug: fields.slug,
      name: fields.name,
      role_label: fields.role_label,
      income_mode: fields.income_mode,
      monthly_salary: Number(fields.monthly_salary || 0),
      daily_income_target: Number(fields.daily_income_target || 0),
      savings_goal_monthly: Number(fields.savings_goal_monthly || 0),
      currency: 'INR',
      notes: fields.notes || '',
      created_at: new Date().toISOString(),
    };
    await this.profiles.insertOne(doc);
    return stripMongoId(doc);
  }

  async updateProfile(id, patch) {
    await this.profiles.updateOne({ id: String(id) }, { $set: patch });
    return this.getProfileById(id);
  }

  async deleteProfile(id) {
    const pid = String(id);
    await Promise.all([
      this.fixedExpenses.deleteMany({ profile_id: pid }),
      this.dailyEntries.deleteMany({ profile_id: pid }),
      this.aiMessages.deleteMany({ profile_id: pid }),
    ]);
    const res = await this.profiles.deleteOne({ id: pid });
    return res.deletedCount > 0;
  }

  async listFixedExpenses(profileId) {
    const docs = await this.fixedExpenses
      .find({ profile_id: String(profileId) })
      .sort({ monthly_amount: -1, created_at: 1 })
      .toArray();
    return docs.map(stripMongoId);
  }

  async getFixedExpenseById(id) {
    return stripMongoId(await this.fixedExpenses.findOne({ id: String(id) }));
  }

  async createFixedExpense(profileId, fields) {
    const doc = {
      id: crypto.randomUUID(),
      profile_id: String(profileId),
      title: fields.title,
      category: fields.category,
      monthly_amount: Number(fields.monthly_amount),
      due_day: Number(fields.due_day),
      is_active: 1,
      created_at: new Date().toISOString(),
    };
    await this.fixedExpenses.insertOne(doc);
    return stripMongoId(doc);
  }

  async updateFixedExpense(id, patch) {
    await this.fixedExpenses.updateOne(
      { id: String(id) },
      { $set: { ...patch, is_active: patch.is_active ? 1 : 0 } }
    );
    return this.getFixedExpenseById(id);
  }

  async deleteFixedExpense(id) {
    const res = await this.fixedExpenses.deleteOne({ id: String(id) });
    return res.deletedCount > 0;
  }

  async listDailyEntries(profileId, targetMonth) {
    const prefix = `${targetMonth}-`;
    const docs = await this.dailyEntries
      .find({
        profile_id: String(profileId),
        entry_date: { $regex: `^${prefix}` },
      })
      .sort({ entry_date: -1, created_at: -1 })
      .toArray();
    return docs.map(stripMongoId);
  }

  async getDailyEntryById(id) {
    return stripMongoId(await this.dailyEntries.findOne({ id: String(id) }));
  }

  async createDailyEntry(profileId, fields) {
    const doc = {
      id: crypto.randomUUID(),
      profile_id: String(profileId),
      entry_date: fields.entry_date,
      entry_type: fields.entry_type,
      entry_scope: fields.entry_scope,
      category: fields.category,
      title: fields.title,
      amount: Number(fields.amount),
      notes: fields.notes || '',
      created_at: new Date().toISOString(),
    };
    await this.dailyEntries.insertOne(doc);
    return stripMongoId(doc);
  }

  async updateDailyEntry(id, patch) {
    await this.dailyEntries.updateOne({ id: String(id) }, { $set: patch });
    return this.getDailyEntryById(id);
  }

  async deleteDailyEntry(id) {
    const res = await this.dailyEntries.deleteOne({ id: String(id) });
    return res.deletedCount > 0;
  }

  async listAiMessages(profileId, limit = 50) {
    const docs = await this.aiMessages
      .find({ profile_id: String(profileId) })
      .sort({ created_at: 1 })
      .limit(limit)
      .toArray();
    return docs.map(stripMongoId);
  }

  async addAiMessage(profileId, role, content) {
    await this.aiMessages.insertOne({
      id: crypto.randomUUID(),
      profile_id: String(profileId),
      role,
      content,
      created_at: new Date().toISOString(),
    });
  }

  async clearAiMessages(profileId) {
    await this.aiMessages.deleteMany({ profile_id: String(profileId) });
  }

  async getDiagnosticsCount() {
    return {
      fixedExpenses: await this.fixedExpenses.countDocuments({}),
      dailyEntries: await this.dailyEntries.countDocuments({}),
      regularUsers: await this.users.countDocuments({ role: 'user' }),
    };
  }
}

export async function createStore({ dbPath, mongoUri } = {}) {
  const uri = dbPath ? '' : (mongoUri || process.env.MONGODB_URI || '').trim();
  if (uri) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
    await client.connect();
    const dbName = (process.env.MONGODB_DB || 'bachatbrain').trim();
    const store = new MongoStore(client, client.db(dbName));
    await store.init();
    return store;
  }
  return new SqliteStore(dbPath);
}

export { ensureAdminAccount };
