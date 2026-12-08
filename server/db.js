import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, normalizePhone } from './auth.js';

const DEFAULT_CATEGORIES = {
  expense: [
    { key: 'tiffin', label: 'Morning Tiffin', defaultAmount: 40 },
    { key: 'lunch', label: 'Lunch', defaultAmount: 100 },
    { key: 'snacks', label: 'Evening Snacks', defaultAmount: 40 },
    { key: 'dinner', label: 'Dinner', defaultAmount: 100 },
    { key: 'home_cooking', label: 'Home Cooking / Groceries', defaultAmount: 60 },
    { key: 'fuel', label: 'Fuel / Petrol', defaultAmount: 120 },
    { key: 'other', label: 'Other Daily Expense', defaultAmount: 50 },
  ],
  income: [
    { key: 'delivery_earnings', label: 'Swiggy / Gig Earnings', defaultAmount: 700 },
    { key: 'bonus_tips', label: 'Incentives & Tips', defaultAmount: 150 },
    { key: 'side_income', label: 'Side / Extra Income', defaultAmount: 500 },
    { key: 'salary_extra', label: 'Overtime / Bonus', defaultAmount: 1000 },
  ],
  fixed: [
    { key: 'housing', label: 'House Rent' },
    { key: 'transport', label: 'Scooty / Bike Rent' },
    { key: 'loan', label: 'Loan / EMI' },
    { key: 'utilities', label: 'Mobile / Internet' },
    { key: 'other', label: 'Other Monthly Bill' },
  ],
};

export function getCategoriesMeta() {
  return DEFAULT_CATEGORIES;
}

export function formatYearMonth(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function initDatabase(dbPath) {
  const resolvedPath =
    dbPath || process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'cashflow.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      income_mode TEXT NOT NULL CHECK(income_mode IN ('salaried', 'daily_gig')),
      monthly_salary REAL NOT NULL DEFAULT 0,
      daily_income_target REAL NOT NULL DEFAULT 0,
      savings_goal_monthly REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_user
      ON profiles(user_id);

    CREATE TABLE IF NOT EXISTS fixed_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      monthly_amount REAL NOT NULL,
      due_day INTEGER NOT NULL DEFAULT 5,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS daily_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      entry_date TEXT NOT NULL,
      entry_type TEXT NOT NULL CHECK(entry_type IN ('income', 'expense')),
      entry_scope TEXT NOT NULL DEFAULT 'daily' CHECK(entry_scope IN ('daily', 'one_time')),
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_daily_entries_profile_date
      ON daily_entries(profile_id, entry_date);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Backward-compatible migration for existing SQLite databases
  const entryCols = db.prepare('PRAGMA table_info(daily_entries)').all();
  if (!entryCols.some((c) => c.name === 'entry_scope')) {
    db.exec(
      "ALTER TABLE daily_entries ADD COLUMN entry_scope TEXT NOT NULL DEFAULT 'daily';"
    );
  }

  ensureAdminAccount(db);
  return db;
}

export function ensureAdminAccount(db) {
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (existingAdmin) return;

  const adminName = (process.env.ADMIN_NAME || 'Platform Admin').trim();
  const adminPhone = normalizePhone(process.env.ADMIN_PHONE || '9999999999') || '9999999999';
  const adminPassword = String(process.env.ADMIN_PASSWORD || 'Admin@1234');

  const res = db
    .prepare(
      `INSERT INTO users (name, phone, email, password_hash, role, is_active)
       VALUES (?, ?, '', ?, 'admin', 1)`
    )
    .run(adminName, adminPhone, hashPassword(adminPassword));

  const adminUserId = Number(res.lastInsertRowid);
  db.prepare(
    `INSERT INTO profiles (user_id, slug, name, role_label, income_mode, monthly_salary, daily_income_target, savings_goal_monthly, notes)
     VALUES (?, ?, ?, 'Administrator Personal', 'salaried', 0, 0, 0, 'Clean personal tracker for admin')`
  ).run(adminUserId, `admin-personal-${adminUserId}`, `${adminName} (Personal)`);
}
