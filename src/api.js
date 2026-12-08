const TOKEN_KEY = 'bachatbrain_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getMeta: () => request('/api/meta'),

  // Auth
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),
  deleteMyAccount: (password) =>
    request('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) }),

  // User Profiles & Tracking
  getProfiles: () => request('/api/profiles'),
  createProfile: (payload) =>
    request('/api/profiles', { method: 'POST', body: JSON.stringify(payload) }),
  updateProfile: (id, payload) =>
    request(`/api/profiles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteProfile: (id) =>
    request(`/api/profiles/${id}`, { method: 'DELETE' }),
  getDashboard: (id, month) =>
    request(`/api/profiles/${id}/dashboard?month=${encodeURIComponent(month)}`),

  addFixedExpense: (profileId, payload) =>
    request(`/api/profiles/${profileId}/fixed-expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFixedExpense: (expenseId, payload) =>
    request(`/api/fixed-expenses/${expenseId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteFixedExpense: (expenseId) =>
    request(`/api/fixed-expenses/${expenseId}`, { method: 'DELETE' }),

  addEntry: (profileId, payload) =>
    request(`/api/profiles/${profileId}/entries`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateEntry: (entryId, payload) =>
    request(`/api/entries/${entryId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteEntry: (entryId) =>
    request(`/api/entries/${entryId}`, { method: 'DELETE' }),

  downloadCsv: async (profileId, month) => {
    const token = getStoredToken();
    const res = await fetch(
      `/api/profiles/${profileId}/export.csv?month=${encodeURIComponent(month)}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      throw new Error('Failed to export CSV.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bachatbrain-${month}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  analyzeWithAI: (profileId, month, language = 'en_hi') =>
    request(
      `/api/profiles/${profileId}/ai/analyze?month=${encodeURIComponent(month)}&language=${encodeURIComponent(language)}`,
      {
        method: 'POST',
        body: JSON.stringify({ month, language }),
      }
    ),
  sendAIChat: (profileId, message, month, language = 'en_hi') =>
    request(`/api/profiles/${profileId}/ai/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, month, language }),
    }),
  clearAIChat: (profileId) =>
    request(`/api/profiles/${profileId}/ai/chat`, { method: 'DELETE' }),

  getAISettings: () => request('/api/settings/ai'),
  saveAISettings: (payload) =>
    request('/api/settings/ai', { method: 'PUT', body: JSON.stringify(payload) }),

  // Admin Panel
  getAdminOverview: (month) =>
    request(`/api/admin/overview?month=${encodeURIComponent(month)}`),
  getAdminUserDetails: (userId, month) =>
    request(`/api/admin/users/${userId}?month=${encodeURIComponent(month)}`),
  updateAdminUser: (userId, payload) =>
    request(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteAdminUser: (userId) =>
    request(`/api/admin/users/${userId}`, { method: 'DELETE' }),
};

export function formatINR(value) {
  const num = Math.round(Number(value) || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}₹${Math.abs(num).toLocaleString('en-IN')}`;
}
