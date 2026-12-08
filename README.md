# BachatBrain AI — Multi-User Expense Control, Admin Panel & Savings Brain

A multi-user daily & monthly income, expense control, overspend-alert, and OpenAI-powered personal savings platform supporting **Hindi, English, Hinglish, and Indian regional languages** (`বাংলা`, `मराठी`, `தமிழ்`, `తెలుగు`, `ଓଡ଼ିଆ`).

---

## Core Features

1. **Clean Zero-Data Start + Separate User Login & Registration**
   - Users register with **Full Name, Mobile Number, Password/PIN**, work role, and income type (`Salaried` or `Daily Gig`).
   - Every user starts completely blank with zero dummy entries and enjoys strict private isolation for their own income, fixed bills, daily food/spending logs, alerts, CSV export, and AI advisor.
2. **Admin Login & Full Admin Panel**
   - Dedicated Admin login portal (`ADMIN_PHONE` / `ADMIN_PASSWORD` in `.env`).
   - Admins can view all registered users, combined monthly cashflow health, users in deficit, inspect any user's fixed bills, daily logs, alerts, and AI chat history, reset passwords, disable/delete accounts, and configure global OpenAI credentials.
3. **Per-Day Income & Expense Tracker + Real-Time Overspend Alerts**
   - 1-tap quick logging for Morning Tiffin, Lunch, Evening Snacks, Dinner, Home Cooking, Fuel, and Daily Gig payouts.
   - Automatic alerts when outflow exceeds income, projected month-end balance goes negative, or fixed commitments exceed 65% of income.
4. **OpenAI "Savings Brain" + What-If Simulator**
   - Analyzes your live numbers via OpenAI (`gpt-4o-mini` / `gpt-4o`) in your selected language (`EN + हिन्दी`, `English`, `हिन्दी`, `Hinglish`, `বাংলা`, `मराठी`, `தமிழ்`, `తెలుగు`, `ଓଡ଼ିଆ`), with an automatic rule-based fallback.
5. **Local SQLite Storage & CSV Export**
   - Stored locally in `data/cashflow.db` via Node's built-in `node:sqlite`.

---

## Quick Start (Local Launch)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and configure your Admin credentials and OpenAI key:
   ```bash
   cp .env.example .env
   ```
3. Run in development mode (API on `:4177` + Vite UI on `:5173`):
   ```bash
   npm run dev
   ```
4. Or build and run in production mode on `:4177`:
   ```bash
   npm run build
   npm start
   ```
5. Run automated tests:
   ```bash
   npm test
   ```

---

## GitHub Upload Checklist

**Add these project files/folders to GitHub:**
- `.gitignore`
- `.env.example`
- `README.md`
- `package.json`
- `package-lock.json`
- `render.yaml`
- `vite.config.js`
- `index.html`
- `server/` (`app.js`, `auth.js`, `index.js`, `db.js`, `store.js`, `analytics.js`, `aiAdvisor.js`, `tests/analytics.test.js`)
- `src/` (`main.jsx`, `App.jsx`, `api.js`, `i18n.js`, `index.css`, `components/AuthScreen.jsx`, `components/AdminPanel.jsx`, `components/Charts.jsx`, `components/AISavingsBrain.jsx`, `components/FormattedMarkdown.jsx`, `components/Modals.jsx`)

**NEVER upload these to GitHub (already excluded in `.gitignore`):**
- `.env` (contains your secret OpenAI API key and Admin password!)
- `node_modules/`
- `dist/`
- `data/` (`cashflow.db` local database)
